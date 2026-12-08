import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as nodeModule from 'node:module';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { BatchError, EFFORT_IDS, MAX_LIST, MAX_TARGETS, record, identity, fail, planChanges, validateRequest } from './core.js';

const ADAPTER = '@deepseek-ai/dsh-llm-pi-ai';
const PI_AI = '@earendil-works/pi-ai';
const PLAN_TTL_MS = 15 * 60 * 1000;
const MAX_PLANS = 20;
const MODEL_FIELDS = ['contextWindow', 'input', 'reasoningEfforts'];
const GENERATED = '配置由表达式生成，暂不能安全修改。';
const own = (object, key) => object != null && Object.hasOwn(object, key);
const member = (object, key) => own(object, key) ? object[key] : undefined;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const checkSignal = signal => signal?.throwIfAborted();
const expression = value => value !== null && typeof value === 'object' && '__jsExpr' in value;
const literalRecord = value => record(value) && !expression(value);
const nonemptyInput = value => Array.isArray(value) && value.length && value.every(mode => mode === 'text' || mode === 'image') ? value : null;
const protocolName = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value) ? value : null;

function hasExpression(value) {
  const seen = new Set();
  const pending = [value];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    if (expression(node)) return true;
    seen.add(node);
    for (const child of Object.values(node)) pending.push(child);
  }
  return false;
}

function rawRoute(raw, provider) {
  const providers = member(raw, 'providers');
  const route = member(providers, provider);
  const models = member(route, 'models');
  if (!literalRecord(raw) || !literalRecord(providers) || !literalRecord(route)
    || expression(models) || (models != null && !Array.isArray(models))) return null;
  return route;
}

const hasExplicitModels = route => Array.isArray(route?.models) && route.models.length > 0;

// Inspect only the path relevant to the selected row. Dynamic credentials,
// headers, and unselected fields are preserved in the native detached draft.
function modelRecord(route, { source, index, id }, create = false) {
  if (!route) return null;
  if (source === 'explicit') {
    if (!Array.isArray(route.models)) return null;
    const row = member(route.models, index);
    return literalRecord(row) && member(row, 'id') === id ? row : null;
  }
  if (source !== 'catalog' || hasExplicitModels(route) || id === '__jsExpr') return null;
  let overrides = member(route, 'modelOverrides');
  if (overrides == null) {
    if (!create) return {};
    overrides = route.modelOverrides = {};
  }
  if (!literalRecord(overrides)) return null;
  if (!own(overrides, id)) return create ? (overrides[id] = {}) : {};
  const row = overrides[id];
  return literalRecord(row) && !own(row, 'id') ? row : null;
}

function configuredFields(model) {
  const raw = {};
  for (const field of MODEL_FIELDS) {
    const value = member(model, field);
    if (value === undefined || hasExpression(value)) continue;
    // In pi-ai an undecided context or empty input list inherits, even when
    // schemastery has projected an absent model input as an empty array.
    if (field === 'contextWindow' && value === null) continue;
    if (field === 'input' && !nonemptyInput(value)) continue;
    raw[field] = structuredClone(value);
  }
  return raw;
}

async function installedCatalog(installAnchor) {
  if (typeof installAnchor !== 'string' || typeof nodeModule.findPackageJSON !== 'function') return null;
  try {
    const adapterManifest = nodeModule.createRequire(installAnchor).resolve(`${ADAPTER}/package.json`);
    const manifestFile = nodeModule.findPackageJSON(PI_AI, pathToFileURL(adapterManifest));
    if (!manifestFile) return null;
    const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
    if (manifest.name !== PI_AI) return null;
    // Resolve the installed package's public ESM export. createRequire.resolve
    // cannot see pi-ai's import-only export; don't install a second copy.
    const exportEntry = manifest.exports?.['./providers/all'] ?? manifest.exports?.['./providers/*'];
    const target = typeof exportEntry === 'string' ? exportEntry : exportEntry?.import;
    if (typeof target !== 'string' || !target.startsWith('./')) return null;
    const packageRoot = new URL('.', pathToFileURL(manifestFile));
    const url = new URL(target.replaceAll('*', 'all'), packageRoot);
    if (!url.href.startsWith(packageRoot.href)) return null;
    const { getBuiltinModels } = await import(url.href);
    return typeof getBuiltinModels === 'function' ? getBuiltinModels : null;
  } catch {
    // When the installed dependency cannot provide public metadata, a protocol
    // override is still usable; unknown API stays null rather than guessed.
    return null;
  }
}

function conflict() {
  fail('conflict', '模型配置已经变化。为避免覆盖其他修改，请重新读取列表并预览。');
}

function applyEdits(raw, provider, edits) {
  const route = rawRoute(raw, provider);
  for (const edit of edits) {
    const target = modelRecord(route, edit, true);
    if (!target) conflict();
    for (const { field, after } of edit.fields) {
      if (!MODEL_FIELDS.includes(field) || hasExpression(member(target, field))) conflict();
      if (field === 'reasoningEfforts' && expression(member(route, 'api'))) conflict();
      target[field] = structuredClone(after);
    }
  }
  return raw; // ConfigEditor supplies a detached complete raw configuration.
}

function readbackMatches(raw, value, provider, edits) {
  const effectiveRoute = rawRoute(value, provider);
  const storedRoute = rawRoute(raw, provider);
  if (!effectiveRoute || !storedRoute) return false;
  const effectiveCounts = new Map();
  for (const row of effectiveRoute.models ?? []) {
    const id = member(row, 'id');
    effectiveCounts.set(id, (effectiveCounts.get(id) ?? 0) + 1);
  }
  return edits.every(edit => {
    const stored = modelRecord(storedRoute, edit);
    const effective = modelRecord(effectiveRoute, edit);
    if (!stored || !effective || (edit.source === 'explicit' && effectiveCounts.get(edit.id) !== 1)) return false;
    return edit.fields.every(({ field, after }) => isDeepStrictEqual(member(stored, field), after)
      && isDeepStrictEqual(member(effective, field), after));
  });
}

async function mapLimit(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index], index);
    }
  }));
  return results;
}

function publicRow(row) {
  return {
    id: row.id, name: row.name, api: row.api, contextWindow: row.contextWindow,
    input: row.input, reasoningEfforts: row.reasoningEfforts,
    effortIds: row.effortIds, source: row.source,
    ...(row.error ? { error: row.error } : {}),
  };
}

/** One Host-owned operation layer, shared by the authenticated UI and agent tool. */
export class ModelBatchService {
  constructor(ctx, { now = Date.now, getBuiltinModels } = {}) {
    this.ctx = ctx;
    this.now = now;
    this.getBuiltinModels = getBuiltinModels;
    this.plans = new Map();
    this.lifetime = new AbortController();
  }

  documents() {
    const entries = new Map(this.ctx.configEditor.entries()
      .filter(entry => entry.options.name === ADAPTER)
      .map(entry => [entry.options.id, entry]));
    return this.ctx.settings.describe({ redactSecrets: true }).flatMap(form => {
      const entry = entries.get(form.ns);
      return entry ? [{ entry, form }] : [];
    });
  }

  routes() {
    const forms = new Map(this.documents().map(document => [document.form.ns, document]));
    return this.ctx.llm.listConfigurableProviders().flatMap(directory => {
      try { identity(directory.provider, '供应商 ID'); } catch { return []; }
      const document = forms.get(directory.settingsNs);
      if (!document) return [];
      const path = directory.settingsPath;
      if (!Array.isArray(path) || path.length !== 2 || path[0] !== 'providers' || path[1] !== directory.provider) return [];
      const route = member(document.form.value?.providers, directory.provider);
      if (!literalRecord(route)) return [];
      return [{ directory, ...document, route }];
    });
  }

  locate(provider) {
    identity(provider, '供应商 ID');
    const matches = this.routes().filter(item => item.directory.provider === provider);
    if (matches.length !== 1) fail('unknown-provider', '该供应商不是唯一、可编辑的 pi-ai 配置，请刷新列表。');
    return matches[0];
  }

  assertCurrent(expected, raw) {
    const document = this.documents().find(item => item.form.ns === expected.namespace);
    if (!document || document.entry !== expected.entry || document.form.revision !== expected.revision
      || hash([document.form.value, document.entry.options.config ?? {}]) !== expected.fingerprint
      || (raw !== undefined && hash([document.form.value, raw]) !== expected.fingerprint)) conflict();
  }

  async catalog(provider) {
    // Resolve once against this Host's installation rather than the bundle's
    // dependencies. Tests supply the same catalog interface entirely in memory.
    this.catalogProvider ??= this.getBuiltinModels ?? installedCatalog(this.ctx.get?.('profileContext')?.installAnchor);
    try {
      const load = await this.catalogProvider;
      const models = load?.(provider) ?? [];
      const byId = new Map(models.map(model => [model.id, model]));
      const apis = new Set([...byId.values()].map(model => protocolName(model.api)));
      return { byId, sharedApi: apis.size === 1 ? [...apis][0] : null };
    } catch { return { byId: new Map(), sharedApi: null }; }
  }

  providers() {
    return {
      action: 'providers', maxTargets: MAX_TARGETS,
      // This optional toolbar entry has its own scoped lifetime. Missing means
      // not mounted; never infer successful activation from the package manifest.
      toolbar: this.ctx.bail?.('model-batch/toolbar-health') ?? null,
      providers: this.routes().map(({ directory, form, route }) => ({
        id: directory.provider,
        name: route.displayName || directory.displayName || directory.provider,
        namespace: form.ns,
        count: Array.isArray(route.models) ? route.models.length : 0,
        catalog: !Array.isArray(route.models) || route.models.length === 0,
        ...(directory.error ? { error: '此供应商存在原生配置诊断，保存仍须通过宿主校验。' } : {}),
      })),
    };
  }

  async snapshot(provider, signal) {
    checkSignal(signal);
    const { directory, entry, form, route } = this.locate(provider);
    const config = entry.options.config ?? {};
    const fingerprint = hash([form.value, config]);
    const sourceRoute = rawRoute(config, provider);
    if (!sourceRoute || hasExplicitModels(sourceRoute) !== hasExplicitModels(route)) fail('unsupported', GENERATED);
    const explicit = hasExplicitModels(route);
    let candidates, catalog;
    if (explicit) candidates = route.models;
    else {
      if (directory.declared) fail('empty-models', '此自定义供应商没有已配置模型，请先在原生模型设置中添加。');
      try {
        // Passing the provider alone selects installed catalog discovery. It
        // cannot use credentials or fall back to a provider endpoint.
        candidates = await this.ctx.llm.discoverModels(form.ns, { provider }, signal);
      } catch {
        checkSignal(signal);
        fail('catalog-unavailable', '无法读取此供应商的内置模型目录，请检查供应商状态后重试。');
      }
    }
    checkSignal(signal);
    const routeApi = protocolName(member(sourceRoute, 'api'));
    const fixedApi = routeApi && routeApi === route.api ? routeApi : null;
    const apiInherited = member(sourceRoute, 'api') == null && route.api == null;
    if (apiInherited && !directory.declared) catalog = await this.catalog(provider);
    checkSignal(signal);
    const counts = new Map();
    for (const item of candidates) {
      const id = member(item, 'id');
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const total = candidates.length;
    const rows = await mapLimit(candidates.slice(0, MAX_LIST), 8, async (candidate, index) => {
      checkSignal(signal);
      const id = member(candidate, 'id');
      const source = explicit ? 'explicit' : 'catalog';
      let error;
      try { identity(id); } catch { error = '模型 ID 不受支持。'; }
      if (counts.get(id) !== 1) error = '模型 ID 重复，请先在原生设置中修正。';
      const target = { id, source, index: String(index) };
      const model = !error ? modelRecord(sourceRoute, target) : null;
      const effective = (explicit ? candidate : member(route.modelOverrides, id)) ?? {};
      if (!model || !literalRecord(effective)) error ??= GENERATED;
      const dynamicFields = MODEL_FIELDS.filter(field => hasExpression(member(model, field)));
      if (expression(member(sourceRoute, 'api'))) dynamicFields.push('reasoningEfforts');
      let resolved;
      if (!error) {
        try { resolved = await this.ctx.llm.resolveModelInfo(provider, id, signal); }
        catch { checkSignal(signal); /* Literal fields and built-in metadata can still be edited. */ }
      }
      const raw = error ? {} : configuredFields(model);
      const configured = raw.reasoningEfforts;
      const knownMap = record(configured) && Object.keys(configured).length > 0;
      const effortIds = configured === false ? [] : knownMap ? Object.keys(configured) : (resolved?.reasoning?.efforts ?? []).map(item => item.id);
      const input = nonemptyInput(resolved?.inputModalities) ?? nonemptyInput(effective?.input)
        ?? nonemptyInput(candidate?.inputModalities) ?? nonemptyInput(route.defaultInput);
      const api = error ? null : (fixedApi ?? protocolName(catalog?.byId.get(id)?.api) ?? catalog?.sharedApi ?? null);
      return {
        ...target, api, name: effective?.name || resolved?.name || candidate?.name || id,
        raw, dynamicFields,
        editPath: [...directory.settingsPath, ...(explicit ? ['models', String(index)] : ['modelOverrides', id])],
        contextWindow: resolved?.context?.contextWindow ?? effective?.contextWindow ?? candidate?.contextWindow ?? route.defaultContextWindow ?? null,
        maxTokens: resolved?.defaultMaxTokens ?? effective?.maxTokens ?? null,
        input: input ? [...input] : null,
        reasoningEfforts: configured === false ? false : knownMap ? configured : null,
        reasoningKnown: configured === false || Boolean(knownMap) || Boolean(resolved),
        effortIds,
        ...(error ? { error } : {}),
      };
    });
    checkSignal(signal);
    const snapshot = { provider, namespace: form.ns, revision: form.revision, entry, fingerprint,
      rows, total, truncated: total > MAX_LIST };
    this.assertCurrent(snapshot);
    return snapshot;
  }

  prune() {
    const now = this.now();
    for (const [id, plan] of this.plans) if (plan.expires <= now && !plan.pending) this.plans.delete(id);
    while (this.plans.size >= MAX_PLANS) {
      const first = [...this.plans].find(([, plan]) => !plan.pending);
      if (!first) fail('busy', '批量保存正在进行，请稍后再试。');
      this.plans.delete(first[0]);
    }
  }

  async preview(request, actor, signal) {
    const snapshot = await this.snapshot(request.provider, signal);
    if (snapshot.revision !== request.revision) fail('conflict', '模型列表已过期，请先重新读取，再预览。');
    const { namespace, provider, revision, fingerprint, entry, rows } = snapshot;
    const selectedRows = new Map(rows.map(row => [row.id, row]));
    const change = planChanges(rows, request.models, request.patch);
    const fields = MODEL_FIELDS.filter(field => own(change.patch, field === 'reasoningEfforts' ? 'reasoning' : field));
    for (const id of request.models) {
      if (selectedRows.get(id).dynamicFields.some(field => fields.includes(field))) {
        fail('invalid-model', `模型 ${id} 的选中设置或协议由表达式生成，暂不能安全修改。`);
      }
    }
    const edits = change.changes.map(({ id, fields: changedFields }) => {
      const { source, index } = selectedRows.get(id);
      return { id, source, index, fields: changedFields };
    });
    checkSignal(signal);
    this.prune();
    const planId = randomUUID();
    const expires = this.now() + PLAN_TTL_MS;
    this.plans.set(planId, {
      actor, expires, namespace, provider, revision, fingerprint, entry, edits,
      selected: change.selected, changed: change.changed, fieldCount: change.ops.length,
    });
    return {
      action: 'preview', planId, provider, selected: change.selected,
      changed: change.changed, expiresAt: new Date(expires).toISOString(),
      changes: structuredClone(change.changes), warnings: change.warnings,
    };
  }

  async applyPlan(request, actor, signal, authorizeWrite) {
    const plan = this.plans.get(request.planId);
    if (!plan || plan.actor !== actor || plan.expires <= this.now()) fail('expired-plan', '预览不存在或已过期，请重新预览。');
    if (plan.result) return structuredClone(plan.result); // Idempotent lost-response recovery.
    if (plan.pending) fail('busy', '这份预览正在保存，请勿重复提交。');
    if (plan.failed) fail('invalid-plan', '上次保存未完成，请重新读取并预览后再保存。');
    this.assertCurrent(plan);
    checkSignal(signal);
    if (!plan.fieldCount) {
      plan.result = { action: 'apply', status: 'no-change', provider: plan.provider, selected: plan.selected, changed: 0, fields: 0, revision: plan.revision };
      return structuredClone(plan.result);
    }
    plan.pending = true;
    let admitted = false, savedByHost = false;
    const rawConfigBefore = hash(plan.entry.options.config ?? {});
    try {
      // ConfigEditor owns the HMR queue, profile lock, validation, reconcile
      // and rollback. Its synchronous callback is the last cancellation gate.
      await this.ctx.configEditor.edit(plan.entry, raw => {
        checkSignal(signal);
        authorizeWrite?.();
        if (plan.expires <= this.now()) fail('expired-plan', '预览已过期，请重新预览。');
        this.assertCurrent(plan, raw);
        const next = applyEdits(raw, plan.provider, plan.edits);
        checkSignal(signal);
        admitted = true;
        return next;
      });
      savedByHost = true;
      const after = this.documents().find(item => item.form.ns === plan.namespace);
      if (!admitted || !after || !readbackMatches(after.entry.options.config, after.form.value, plan.provider, plan.edits)) {
        fail('verify-failed', '宿主已处理保存，但读取结果与预览不一致。请重新读取核对，不要重复提交旧预览。');
      }
      plan.result = {
        action: 'apply', status: 'saved', provider: plan.provider,
        selected: plan.selected, changed: plan.changed, fields: plan.fieldCount, revision: after.form.revision,
      };
      return structuredClone(plan.result);
    } catch (error) {
      plan.failed = true;
      if (error instanceof BatchError) throw error;
      if (!admitted) checkSignal(signal);
      if (savedByHost) fail('verify-failed', '宿主已处理保存，但无法核对读取结果。请重新读取，不要重复提交旧预览。');
      let current;
      try { current = this.documents().find(item => item.form.ns === plan.namespace); }
      catch { /* The Host, including its settings service, may be detaching. */ }
      if (current?.form.revision !== plan.revision || hash(current?.entry.options.config ?? {}) !== rawConfigBefore) {
        fail('conflict', '配置版本已经变化，请重新读取核对保存结果并生成新预览。');
      }
      const expressionHint = hasExpression(plan.entry.options.config)
        ? ' 其他设置中仍存在原生表达式，也可能导致宿主拒绝；插件未展开或改写它们。' : '';
      fail('host-rejected', `宿主未确认这批设置已保存。请重新读取核对结果，并检查模型设置是否符合当前供应商配置。${expressionHint}`);
    } finally { plan.pending = false; }
  }

  dispatch(request, { actor, signal, authorizeWrite } = {}) {
    if (this.lifetime.signal.aborted) return Promise.reject(new BatchError('disposed', '插件已停止，请刷新页面。'));
    const combined = signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal;
    return this.run(request, actor, combined, authorizeWrite);
  }

  async run(request, actor, signal, authorizeWrite) {
    validateRequest(request);
    if (typeof actor !== 'string' || !actor) fail('access-denied', '缺少调用者身份。');
    checkSignal(signal);
    switch (request.action) {
      case 'providers': return this.providers();
      case 'list': {
        const snapshot = await this.snapshot(request.provider, signal);
        const query = request.search?.toLowerCase() ?? '';
        const rows = query ? snapshot.rows.filter(row => `${row.id} ${row.name}`.toLowerCase().includes(query)) : snapshot.rows;
        const offset = request.offset ?? 0;
        const limit = request.limit ?? MAX_LIST;
        const end = Math.min(offset + limit, rows.length);
        return { action: 'list', provider: snapshot.provider, namespace: snapshot.namespace,
          revision: snapshot.revision, models: rows.slice(offset, end).map(publicRow), total: snapshot.total,
          totalMatching: rows.length, nextOffset: end < rows.length ? end : null,
          truncated: snapshot.truncated, maxTargets: MAX_TARGETS };
      }
      case 'preview': return this.preview(request, actor, signal);
      case 'apply': return this.applyPlan(request, actor, signal, authorizeWrite);
    }
  }

  dispose() {
    this.lifetime.abort();
    this.plans.clear();
    // Never wait for work queued behind the HMR transaction that is disposing
    // this plugin. A queued callback checks cancellation before changing raw
    // config. A transaction already admitted must complete in Native Host.
  }
}
