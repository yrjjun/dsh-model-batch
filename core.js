import { isDeepStrictEqual } from 'node:util';

export const EFFORT_IDS = Object.freeze(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
export const MAX_TARGETS = 500;
export const MAX_LIST = 2000;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
const own = (value, key) => value != null && Object.hasOwn(value, key);

export class BatchError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BatchError';
    this.code = `model-batch/${code}`;
  }
}

export function record(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function fail(code, message) {
  throw new BatchError(code, message);
}

export function onlyKeys(value, allowed, label) {
  if (!record(value)) fail('invalid-input', `${label}必须是对象。`);
  if (Object.keys(value).some(key => !allowed.includes(key))) {
    fail('invalid-input', `${label}含不支持的字段。`);
  }
}

export function identity(value, label = '模型 ID') {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 || /[\u0000-\u001f\u007f]/u.test(value) || FORBIDDEN.has(value)) {
    fail('invalid-input', `${label}无效。`);
  }
  return value; // Model IDs are opaque: never split on dots/slashes or trim them.
}

export function parseTokens(value) {
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.length > 64) fail('invalid-context', '上下文输入过长。');
    const match = /^([0-9]+)(?:\.([0-9]+))?\s*([km])?$/i.exec(text);
    if (!match) fail('invalid-context', '上下文须为正整数，或使用 K/M 后缀，例如 128K、1M。');
    // Validate the exact decimal BEFORE converting to Number; never round a fractional/unsafe token count.
    const fraction = match[2] ?? '';
    const denominator = 10n ** BigInt(fraction.length);
    const multiplier = { k: 1024n, m: 1048576n }[match[3]?.toLowerCase()] ?? 1n;
    const numerator = BigInt(match[1] + fraction) * multiplier;
    if (numerator % denominator !== 0n) fail('invalid-context', '上下文 token 数必须是安全范围内的正整数。');
    const tokens = numerator / denominator;
    if (tokens < 1n || tokens > BigInt(Number.MAX_SAFE_INTEGER)) fail('invalid-context', '上下文 token 数必须是安全范围内的正整数。');
    return Number(tokens);
  }
  if (!Number.isSafeInteger(value) || value < 1) {
    fail('invalid-context', '上下文 token 数必须是安全范围内的正整数。');
  }
  return value;
}

export function normalizeEfforts(value) {
  if (!record(value) || !Object.keys(value).length) fail('invalid-efforts', '至少勾选一个思考强度档位。');
  if (Object.keys(value).some(key => !EFFORT_IDS.includes(key))) {
    fail('invalid-efforts', `当前 DSH 仅支持这些档位：${EFFORT_IDS.join(', ')}；可自定义各档位的请求值。`);
  }
  const next = {};
  for (const id of EFFORT_IDS) {
    if (!own(value, id)) continue;
    const wire = value[id];
    if (id === 'off' && (wire === null || (typeof wire === 'string' && !wire.trim()))) {
      next[id] = null;
    } else {
      if (typeof wire !== 'string' || !wire.trim() || wire.length > 256 || /[\u0000-\u001f\u007f]/u.test(wire)) {
        fail('invalid-efforts', `${id} 的请求值必须是 1–256 字符的非空文本；只有 off 可留空。`);
      }
      next[id] = wire.trim();
    }
  }
  return next;
}

export function normalizePatch(value) {
  onlyKeys(value, ['contextWindow', 'input', 'reasoning'], '修改项');
  const patch = {};
  if (own(value, 'contextWindow')) patch.contextWindow = parseTokens(value.contextWindow);
  if (own(value, 'input')) {
    if (!Array.isArray(value.input) || !value.input.length || value.input.some(item => item !== 'text' && item !== 'image')) {
      fail('invalid-input-types', '支持类型须为 text/image 的非空组合。');
    }
    patch.input = ['text', 'image'].filter(item => value.input.includes(item));
  }
  if (own(value, 'reasoning')) {
    onlyKeys(value.reasoning, ['mode', 'efforts'], '思考配置');
    const { mode } = value.reasoning;
    if (!['hide', 'replace', 'append'].includes(mode)) fail('invalid-efforts', '思考配置模式须为 hide、replace 或 append。');
    if (mode === 'hide') {
      if (own(value.reasoning, 'efforts')) fail('invalid-efforts', '隐藏选项时不能同时提交思考档位。');
      patch.reasoning = { mode };
    } else {
      patch.reasoning = { mode, efforts: normalizeEfforts(value.reasoning.efforts) };
    }
  }
  if (!Object.keys(patch).length) fail('empty-patch', '请至少选择一个要批量修改的字段。');
  return patch;
}

export function normalizeTargets(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_TARGETS) {
    fail('invalid-targets', `请勾选 1–${MAX_TARGETS} 个模型，不会自动选中全部模型。`);
  }
  const targets = value.map(id => identity(id));
  if (new Set(targets).size !== targets.length) fail('invalid-targets', '模型选择不能包含重复 ID。');
  return targets;
}

function beforeValue(row, field) {
  if (own(row.raw, field) && row.raw[field] !== undefined) return structuredClone(row.raw[field]);
  return { inherited: true, current: structuredClone(row[field] ?? null) };
}

function nextEfforts(row, reasoning) {
  if (reasoning.mode === 'hide') return false;
  if (reasoning.mode === 'replace') return structuredClone(reasoning.efforts);
  const current = row.raw.reasoningEfforts;
  let base;
  if (record(current) && Object.keys(current).length) {
    // Retain every existing wire value; append never replaces a configured key.
    base = structuredClone(current);
  } else if (current === false || (row.reasoningKnown && row.effortIds.length === 0)) {
    base = {};
  } else {
    const requested = Object.keys(reasoning.efforts);
    if (row.reasoningKnown && requested.every(id => row.effortIds.includes(id))) return undefined;
    fail('inherited-efforts', `模型 ${row.id} 的现有思考档位继承自内置目录，未公开请求映射，不能无损增补。请改用“替换档位”，明确填写要保留的完整档位。`);
  }
  for (const id of EFFORT_IDS) {
    if (own(reasoning.efforts, id) && !own(base, id)) base[id] = reasoning.efforts[id];
  }
  return base;
}

const GOOGLE_LEVELS = new Set(['minimal', 'low', 'medium', 'high']);

// Check the result, not just the request: append(off) is valid if a thinking
// level survives. Catalog-inherited no-ops and unrelated fields are untouched.
function validateFinalEfforts(row, map) {
  const entries = Object.entries(map);
  if (!entries.some(([level]) => level !== 'off')) {
    fail('invalid-efforts', `模型 ${row.id} 的最终档位不能只有 off。请保留至少一个思考档位，或使用“隐藏思考选项”。`);
  }
  // Match the native Gemini editor. Without trustworthy protocol metadata we
  // must not authorize a mapping the installed transport may be unable to send.
  if ((row.api === 'google-generative-ai' || !row.api) && entries.some(([level, wire]) => !GOOGLE_LEVELS.has(level) || wire !== level)) {
    const why = row.api ? '使用 Gemini 协议' : '无法确认有效协议';
    fail('protocol-efforts', `模型 ${row.id} ${why}：仅支持 minimal、low、medium、high 的同名请求值。若增补会保留不兼容的旧值，请完整替换。`);
  }
  if (row.api === 'google-vertex' && entries.some(([level, wire]) => level !== 'off' && (typeof wire !== 'string' || !GOOGLE_LEVELS.has(wire.toLowerCase())))) {
    fail('protocol-efforts', `模型 ${row.id} 使用 Google Vertex 协议，非 off 档位的请求值必须映射到 minimal、low、medium 或 high。`);
  }
}

/** Produce only selected model-field SET operations; never replace a provider/model array. */
export function planChanges(rows, targetIds, patchInput) {
  const selected = normalizeTargets(targetIds);
  const patch = normalizePatch(patchInput);
  const byId = new Map(rows.map(row => [row.id, row]));
  const ops = [];
  const changes = [];
  const warnings = [];
  for (const id of selected) {
    const row = byId.get(id);
    if (!row) fail('unknown-model', `所选模型 ${id} 不在当前列表中，请重新读取。`);
    if (row.error) fail('invalid-model', `模型 ${id} 暂不能编辑：${row.error}`);
    if (!Array.isArray(row.editPath) || row.editPath.some(part => typeof part !== 'string' || FORBIDDEN.has(part))) {
      fail('invalid-model', '模型配置路径不受支持。');
    }
    const values = {};
    if (own(patch, 'contextWindow')) {
      values.contextWindow = patch.contextWindow;
      if (Number.isFinite(row.maxTokens) && row.maxTokens > patch.contextWindow) {
        warnings.push(`${id} 的当前输出上限大于新上下文长度；本次不会自动修改输出上限。`);
      }
    }
    if (own(patch, 'input')) values.input = patch.input;
    if (patch.reasoning) {
      const next = nextEfforts(row, patch.reasoning);
      if (next !== undefined) values.reasoningEfforts = next;
    }
    const fields = [];
    for (const [field, after] of Object.entries(values)) {
      if (own(row.raw, field) && isDeepStrictEqual(row.raw[field], after)) continue;
      if (field === 'reasoningEfforts' && after !== false) validateFinalEfforts(row, after);
      fields.push({ field, before: beforeValue(row, field), after: structuredClone(after) });
      ops.push({ op: 'set', path: [...row.editPath, field], value: structuredClone(after) });
    }
    if (fields.length) changes.push({ id, name: row.name, fields });
  }
  if (patch.reasoning?.mode === 'hide') warnings.push('隐藏思考强度选项只修改 DSH 的能力声明，不保证关闭上游默认思考。');
  if (patch.reasoning?.mode === 'replace' || patch.reasoning?.mode === 'append') {
    warnings.push('档位名称及请求值必须得到实际模型/接口支持；本插件不探测或提升模型能力。');
  }
  return { selected: selected.length, changed: changes.length, changes, ops, warnings: [...new Set(warnings)], patch };
}

export function validateRequest(value) {
  if (!record(value)) fail('invalid-input', '请求必须是对象。');
  if (typeof value.action !== 'string') fail('invalid-action', '操作须为 providers、list、preview 或 apply。');
  const keys = {
    providers: ['action'],
    list: ['action', 'provider', 'search', 'offset', 'limit'],
    preview: ['action', 'provider', 'models', 'revision', 'patch'],
    apply: ['action', 'planId'],
  }[value.action];
  if (typeof value.action !== 'string' || !Array.isArray(keys)) fail('invalid-action', '操作须为 providers、list、preview 或 apply。');
  onlyKeys(value, keys, '请求');
  if (value.action === 'list' || value.action === 'preview') identity(value.provider, '供应商 ID');
  if (value.action === 'list') {
    if (own(value, 'search') && (typeof value.search !== 'string' || value.search.length > 200)) fail('invalid-input', '搜索文本最多 200 字符。');
    if (own(value, 'offset') && (!Number.isSafeInteger(value.offset) || value.offset < 0 || value.offset > MAX_LIST)) fail('invalid-input', '列表偏移量无效。');
    if (own(value, 'limit') && (!Number.isSafeInteger(value.limit) || value.limit < 1 || value.limit > MAX_LIST)) fail('invalid-input', `每页条数须为 1–${MAX_LIST}。`);
  }
  if (value.action === 'preview') {
    if (!Number.isSafeInteger(value.revision) || value.revision < 0) fail('invalid-revision', '请使用读取列表时返回的配置版本。');
    normalizeTargets(value.models);
    normalizePatch(value.patch);
  }
  if (value.action === 'apply' && (typeof value.planId !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.planId))) {
    fail('invalid-plan', '请先预览，并使用返回的 planId 保存。');
  }
  return value;
}
