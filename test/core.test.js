import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  BatchError, EFFORT_IDS, MAX_LIST, MAX_TARGETS, identity, normalizeEfforts,
  normalizePatch, normalizeTargets, parseTokens, planChanges, record, validateRequest,
} from '../core.js';

// All fixtures are synthetic. This suite imports no packages, config, or credentials.
const PROVIDER = 'test.vendor/route';
const MODEL = 'org/model.v1';
const PLAN_ID = '12345678-1234-4234-8234-123456789abc';
const errorCode = code => error => {
  assert.ok(error instanceof BatchError, `expected BatchError, received ${error?.name}`);
  assert.equal(error.code, `model-batch/${code}`);
  return true;
};
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function row(overrides = {}) {
  return {
    id: MODEL, name: 'Synthetic model', raw: { contextWindow: 4096, input: ['text'], reasoningEfforts: { off: null, low: 'vendor-low' } },
    contextWindow: 4096, input: ['text'], reasoningEfforts: { off: null, low: 'vendor-low' },
    api: 'openai-completions', effortIds: ['off', 'low'], reasoningKnown: true, maxTokens: 1024,
    editPath: ['providers', PROVIDER, 'models', '0'], ...overrides,
  };
}
const previewRequest = overrides => ({
  action: 'preview', provider: PROVIDER, models: [MODEL], revision: 4,
  patch: { contextWindow: '128K' }, ...overrides,
});

describe('contextWindow: binary K/M parsing and positive safe-integer bounds', () => {
  const valid = [
    [1, 1], [4096, 4096], ['128K', 131072], ['128 k', 131072],
    ['2m', 2097152], ['\t16 K\n', 16384], ['0001024', 1024],
    // Fractional capacity notation is allowed only when the resulting token count is integral.
    ['1.5K', 1536], ['0.5M', 524288],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
  ];
  for (const [input, expected] of valid) {
    test(`accept ${JSON.stringify(input)} => ${expected}`, () => assert.equal(parseTokens(input), expected));
  }
  test('REGRESSION: decimal text must not round a fractional/over-bound value into an allowed integer', () => {
    for (const input of ['1.0000000000000001', '9007199254740991.1', '1.0000000000000001K']) {
      assert.throws(() => parseTokens(input), errorCode('invalid-context'), `must not round ${input} into an integer`);
    }
  });
  const invalid = [
    ['zero', 0], ['negative zero', -0], ['negative', -1], ['fraction', 1.5],
    ['NaN', NaN], ['Infinity', Infinity], ['negative Infinity', -Infinity],
    ['unsafe integer', Number.MAX_SAFE_INTEGER + 1], ['null', null], ['undefined', undefined],
    ['boolean', true], ['array', [1024]], ['object', {}], ['bigint', 1024n],
    ['empty', ''], ['whitespace', ' '], ['zero string', '0'], ['zero K', '0K'],
    ['fraction string', '1.5'], ['fractional K tokens', '0.1K'], ['fractional M tokens', '0.1M'],
    ['NaN string', 'NaN'], ['Infinity string', 'Infinity'], ['negative string', '-1'],
    ['exponent syntax', '1e3'], ['hex syntax', '0x100'], ['bytes suffix', '128KB'],
    ['unsafe string', '9007199254740992'], ['unsafe K', '8796093022208K'],
    ['unsafe M', '8589934592M'], ['gigantic integer', '9'.repeat(400)],
  ];
  for (const [label, input] of invalid) {
    test(`reject ${label}`, () => assert.throws(() => parseTokens(input), errorCode('invalid-context')));
  }
});

describe('request and patch validation', () => {
  test('only plain or null-prototype records are accepted', () => {
    assert.equal(record({}), true);
    assert.equal(record(Object.create(null)), true);
    for (const value of [null, [], new Date(), new Map(), Object.create({ inherited: true })]) assert.equal(record(value), false);
  });
  test('IDs remain exact opaque strings, including dots, slashes and significant spaces', () => {
    for (const id of [MODEL, 'model', 'model.v1', 'org/model', ' model ', 'toString']) assert.equal(identity(id), id);
  });
  for (const id of ['', ' ', '__proto__', 'prototype', 'constructor', 'a\u0000b', 'a\u007fb', 'x'.repeat(1025), null, 4]) {
    test(`reject invalid ID ${JSON.stringify(id)?.slice(0, 45)}`, () => assert.throws(() => identity(id), errorCode('invalid-input')));
  }
  test('all seven effort IDs and off:null normalize without modifying input', () => {
    assert.deepEqual(EFFORT_IDS, ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
    const input = freeze({ max: ' custom-max ', off: null, minimal: 'a', low: 'b', medium: 'c', high: 'd', xhigh: 'e' });
    const result = normalizeEfforts(input);
    assert.deepEqual(Object.keys(result), EFFORT_IDS);
    assert.equal(result.max, 'custom-max');
    assert.equal(result.off, null);
    assert.equal(input.max, ' custom-max ');
  });
  test('only off accepts blank/null wire values', () => {
    for (const value of [null, '', ' \t ']) assert.deepEqual(normalizeEfforts({ off: value }), { off: null });
    assert.deepEqual(normalizeEfforts({ off: ' none ' }), { off: 'none' });
    for (const id of EFFORT_IDS.filter(id => id !== 'off')) {
      for (const value of [null, '', '  ', 0, false, undefined, [], {}]) {
        assert.throws(() => normalizeEfforts({ [id]: value }), errorCode('invalid-efforts'), `${id} must reject ${String(value)}`);
      }
    }
  });
  test('unknown efforts, oversized wires, control characters, and empty maps reject', () => {
    for (const value of [{}, [], null, { ultra: 'ultra' }, { HIGH: 'high' }, { low: 'x'.repeat(257) }, { low: 'a\nb' }]) {
      assert.throws(() => normalizeEfforts(value), errorCode('invalid-efforts'));
    }
  });
  for (const key of ['__proto__', 'prototype', 'constructor']) {
    test(`reject dangerous own ${key} properties at every input object boundary`, () => {
      const dangerous = JSON.parse(`{"${key}":"pollution-probe"}`);
      assert.throws(() => normalizeEfforts(dangerous), errorCode('invalid-efforts'));
      assert.throws(() => normalizePatch({ contextWindow: 8192, ...dangerous }), errorCode('invalid-input'));
      assert.throws(() => normalizePatch({ reasoning: { mode: 'hide', ...dangerous } }), errorCode('invalid-input'));
      assert.throws(() => validateRequest({ action: 'providers', ...dangerous }), errorCode('invalid-input'));
      assert.equal(Object.prototype['pollution-probe'], undefined);
    });
  }
  test('patch is an explicit allowlist with no empty/implicit modification', () => {
    assert.deepEqual(normalizePatch({ contextWindow: '128K' }), { contextWindow: 131072 });
    assert.deepEqual(normalizePatch({ input: ['image', 'text', 'image'] }), { input: ['text', 'image'] });
    assert.deepEqual(normalizePatch({ reasoning: { mode: 'hide' } }), { reasoning: { mode: 'hide' } });
    assert.throws(() => normalizePatch({}), errorCode('empty-patch'));
    for (const value of [{ maxTokens: 4096 }, { headers: {} }, { credential: 'ref' }, { contextWindow: 4096, extra: true }, null, []]) {
      assert.throws(() => normalizePatch(value), errorCode('invalid-input'));
    }
    for (const input of [[], ['audio'], ['TEXT'], ['text', null], 'text', null]) {
      assert.throws(() => normalizePatch({ input }), errorCode('invalid-input-types'));
    }
  });
  test('reasoning modes require their exact payload shape', () => {
    for (const reasoning of [{ mode: 'hide', efforts: { off: null } }, { mode: 'toggle' }, { mode: 'replace' }, { mode: 'append', efforts: {} }]) {
      assert.throws(() => normalizePatch({ reasoning }), errorCode('invalid-efforts'));
    }
    assert.throws(() => normalizePatch({ reasoning: { mode: 'hide', enabled: false } }), errorCode('invalid-input'));
    assert.deepEqual(normalizePatch({ reasoning: { mode: 'replace', efforts: { off: null, high: 'h' } } }), {
      reasoning: { mode: 'replace', efforts: { off: null, high: 'h' } },
    });
  });
  test('target selection is required, bounded, exact, and duplicate-free', () => {
    assert.deepEqual(normalizeTargets([MODEL, 'MODEL']), [MODEL, 'MODEL']);
    assert.equal(normalizeTargets(Array.from({ length: MAX_TARGETS }, (_, i) => `model-${i}`)).length, MAX_TARGETS);
    for (const targets of [undefined, null, [], MODEL, [MODEL, MODEL], Array.from({ length: MAX_TARGETS + 1 }, (_, i) => `m-${i}`)]) {
      assert.throws(() => normalizeTargets(targets), errorCode('invalid-targets'));
    }
  });
  test('valid action payloads, pagination bounds, and revision zero are supported', () => {
    for (const request of [
      { action: 'providers' }, { action: 'list', provider: PROVIDER },
      { action: 'list', provider: PROVIDER, search: 'model', offset: 0, limit: MAX_LIST },
      previewRequest({ revision: 0 }), { action: 'apply', planId: PLAN_ID },
    ]) assert.equal(validateRequest(request), request);
  });
  test('unknown fields are rejected per-action, not silently ignored', () => {
    for (const request of [
      { action: 'providers', provider: PROVIDER },
      { action: 'list', provider: PROVIDER, models: [MODEL] },
      previewRequest({ providers: [PROVIDER] }),
      { action: 'apply', planId: PLAN_ID, patch: { contextWindow: 99 } },
    ]) assert.throws(() => validateRequest(request), errorCode('invalid-input'));
  });
  for (const action of [undefined, null, 4, [], {}, 'unknown', '__proto__', 'constructor', 'toString']) {
    test(`unknown/prototype action ${JSON.stringify(action)} is a typed failure`, () => {
      assert.throws(() => validateRequest({ action }), errorCode('invalid-action'));
    });
  }
  test('REGRESSION: non-string action is rejected before property-key coercion', () => {
    // This is an ordinary JSON object; using it as a property key first throws TypeError.
    const action = { toString: null, valueOf: null };
    assert.throws(() => validateRequest({ action }), errorCode('invalid-action'));
  });
  test('invalid revision, missing required fields, and malformed plan ID reject', () => {
    for (const revision of [undefined, -1, 1.5, NaN, '4', Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => validateRequest(previewRequest({ revision })), errorCode('invalid-revision'));
    }
    assert.throws(() => validateRequest({ action: 'list' }), errorCode('invalid-input'));
    assert.throws(() => validateRequest(previewRequest({ models: undefined })), errorCode('invalid-targets'));
    for (const planId of [undefined, '', 'not-a-plan', 1, 'x'.repeat(36)]) {
      assert.throws(() => validateRequest({ action: 'apply', planId }), errorCode('invalid-plan'));
    }
  });
  test('list pagination and search reject invalid or excessive values', () => {
    for (const extras of [
      { search: null }, { search: 'x'.repeat(201) }, { offset: -1 }, { offset: 0.5 },
      { offset: MAX_LIST + 1 }, { limit: 0 }, { limit: 1.5 }, { limit: MAX_LIST + 1 }, { limit: null },
    ]) assert.throws(() => validateRequest({ action: 'list', provider: PROVIDER, ...extras }), errorCode('invalid-input'));
  });
});

describe('pure plans modify selected model fields only', () => {
  test('multiple explicit models get individual field SETs, never array replacements', () => {
    const rows = freeze([row(), row({ id: 'untouched', editPath: ['providers', PROVIDER, 'models', '1'] }), row({ id: 'selected-2', editPath: ['providers', PROVIDER, 'models', '2'] })]);
    const before = structuredClone(rows);
    const plan = planChanges(rows, ['selected-2', MODEL], { contextWindow: '16K', input: ['text', 'image'] });
    assert.equal(plan.selected, 2);
    assert.equal(plan.changed, 2);
    assert.deepEqual(plan.changes.map(change => change.id), ['selected-2', MODEL]);
    assert.deepEqual(plan.ops.map(op => op.path), [
      ['providers', PROVIDER, 'models', '2', 'contextWindow'], ['providers', PROVIDER, 'models', '2', 'input'],
      ['providers', PROVIDER, 'models', '0', 'contextWindow'], ['providers', PROVIDER, 'models', '0', 'input'],
    ]);
    assert.ok(plan.ops.every(op => op.op === 'set' && op.path.length === 5));
    assert.deepEqual(rows, before);
  });
  test('catalog model ID dots and slashes are one path segment', () => {
    const model = row({ raw: {}, editPath: ['providers', PROVIDER, 'modelOverrides', MODEL] });
    const plan = planChanges([model], [MODEL], { contextWindow: 8192 });
    assert.deepEqual(plan.ops, [{ op: 'set', path: ['providers', PROVIDER, 'modelOverrides', MODEL, 'contextWindow'], value: 8192 }]);
    assert.deepEqual(plan.changes[0].fields[0].before, { inherited: true, current: 4096 });
  });
  test('no selection, duplicate IDs, unknown IDs, malformed rows/paths reject', () => {
    assert.throws(() => planChanges([row()], [], { input: ['text'] }), errorCode('invalid-targets'));
    assert.throws(() => planChanges([row()], [MODEL, MODEL], { input: ['text'] }), errorCode('invalid-targets'));
    for (const id of ['org/model', 'model.v1', `${MODEL}/child`, 'ORG/model.v1']) {
      assert.throws(() => planChanges([row()], [id], { input: ['image'] }), errorCode('unknown-model'));
    }
    assert.throws(() => planChanges([row({ error: 'Synthetic diagnostic' })], [MODEL], { input: ['text'] }), errorCode('invalid-model'));
    for (const editPath of [null, ['providers', PROVIDER, '__proto__'], ['providers', 'constructor'], ['models', 0]]) {
      assert.throws(() => planChanges([row({ editPath })], [MODEL], { contextWindow: 1024 }), errorCode('invalid-model'));
    }
  });
  test('a context-only edit leaves input/reasoning/maxTokens out of the plan', () => {
    const plan = planChanges([row()], [MODEL], { contextWindow: 512 });
    assert.deepEqual(plan.ops.map(op => op.path.at(-1)), ['contextWindow']);
    assert.ok(plan.warnings.some(warning => warning.includes('输出上限')));
  });
  test('hide is exactly reasoningEfforts:false and already-hidden is no-op', () => {
    const plan = planChanges([row()], [MODEL], { reasoning: { mode: 'hide' } });
    assert.equal(plan.ops.length, 1);
    assert.equal(plan.ops[0].value, false);
    assert.equal(plan.ops[0].path.at(-1), 'reasoningEfforts');
    assert.ok(plan.warnings.some(warning => warning.includes('不保证')));
    assert.equal(planChanges([row({ raw: { reasoningEfforts: false } })], [MODEL], { reasoning: { mode: 'hide' } }).ops.length, 0);
  });
  test('the FINAL reasoning table must contain a thinking level; off-only append may preserve one', () => {
    const off = { off: null };
    const apply = (model, mode) => planChanges([model], [MODEL], { reasoning: { mode, efforts: off } });
    assert.throws(() => apply(row(), 'replace'), errorCode('invalid-efforts'));
    assert.throws(() => apply(row({ raw: { reasoningEfforts: false } }), 'append'), errorCode('invalid-efforts'));
    assert.deepEqual(apply(row({ raw: { reasoningEfforts: { low: 'keep' } } }), 'append').ops[0].value, { low: 'keep', off: null });
  });
  test('Gemini and unconfirmed protocols preflight the complete final map for each selected model', () => {
    const run = (model, mode, efforts) => planChanges([model], [MODEL], { reasoning: { mode, efforts } });
    for (const api of ['google-generative-ai', null]) {
      const model = row({ api });
      for (const efforts of [{ medium: 'custom' }, { xhigh: 'xhigh' }, { low: 'low', off: null }]) {
        assert.throws(() => run(model, 'replace', efforts), errorCode('protocol-efforts'));
      }
      assert.deepEqual(run(model, 'replace', { high: 'high' }).ops[0].value, { high: 'high' });
      assert.throws(() => run(model, 'append', { high: 'high' }), errorCode('protocol-efforts'), 'invalid retained mappings also count');
      assert.equal(planChanges([model], [MODEL], { reasoning: { mode: 'hide' } }).ops[0].value, false);
      assert.equal(planChanges([model], [MODEL], { contextWindow: 8192 }).changed, 1);
    }
    const other = row({ api: 'google-generative-ai', id: 'model2', editPath: ['providers', PROVIDER, 'models', '1'] });
    assert.throws(() => planChanges([row(), other], [MODEL, other.id], { reasoning: { mode: 'replace', efforts: { medium: 'custom' } } }), errorCode('protocol-efforts'));
    const vertex = row({ api: 'google-vertex' });
    assert.throws(() => run(vertex, 'replace', { medium: 'custom' }), errorCode('protocol-efforts'));
    assert.deepEqual(run(vertex, 'replace', { xhigh: 'HIGH' }).ops[0].value, { xhigh: 'HIGH' });
  });
  test('replace uses the complete requested effort map only', () => {
    const plan = planChanges([row()], [MODEL], { reasoning: { mode: 'replace', efforts: { off: null, high: 'vendor-high' } } });
    assert.deepEqual(plan.ops[0].value, { off: null, high: 'vendor-high' });
  });
  test('append preserves every existing wire value and only adds missing keys', () => {
    const existing = { off: 'vendor-disabled', low: ' low-wire-kept-exactly ', xhigh: 'vendor-existing-xhigh' };
    const model = freeze(row({ raw: { reasoningEfforts: existing } }));
    const plan = planChanges([model], [MODEL], { reasoning: { mode: 'append', efforts: { off: null, low: 'MUST-NOT-REPLACE', high: 'new-high' } } });
    assert.deepEqual(plan.ops[0].value, { ...existing, high: 'new-high' });
    assert.deepEqual(model.raw.reasoningEfforts, existing);
    const duplicateOnly = planChanges([model], [MODEL], { reasoning: { mode: 'append', efforts: { low: 'ignored' } } });
    assert.equal(duplicateOnly.ops.length, 0);
    assert.equal(duplicateOnly.changed, 0);
  });
  test('append can add a map after explicitly hidden or confirmed empty efforts', () => {
    for (const model of [row({ raw: { reasoningEfforts: false } }), row({ raw: {}, reasoningKnown: true, effortIds: [] })]) {
      assert.deepEqual(planChanges([model], [MODEL], { reasoning: { mode: 'append', efforts: { off: null, high: 'high' } } }).ops[0].value, { off: null, high: 'high' });
    }
  });
  test('inherited unknown wire mappings refuse lossy append, but existing requested IDs are no-op', () => {
    const inherited = freeze(row({ raw: {}, reasoningEfforts: null, effortIds: ['low', 'high'], reasoningKnown: true }));
    assert.throws(() => planChanges([inherited], [MODEL], { reasoning: { mode: 'append', efforts: { medium: 'medium' } } }), errorCode('inherited-efforts'));
    const noChange = planChanges([inherited], [MODEL], { reasoning: { mode: 'append', efforts: { low: 'ignored', high: 'ignored-too' } } });
    assert.equal(noChange.changed, 0);
    assert.deepEqual(noChange.ops, []);
    const contextOnly = planChanges([inherited], [MODEL], { contextWindow: 8192, reasoning: { mode: 'append', efforts: { low: 'ignored' } } });
    assert.deepEqual(contextOnly.ops.map(op => op.path.at(-1)), ['contextWindow']);
    assert.throws(() => planChanges([row({ raw: {}, reasoningKnown: false, effortIds: [] })], [MODEL], { reasoning: { mode: 'append', efforts: { low: 'low' } } }), errorCode('inherited-efforts'));
  });
  test('already configured values produce no mutation operations', () => {
    const plan = planChanges([row()], [MODEL], { contextWindow: 4096, input: ['text'], reasoning: { mode: 'replace', efforts: { off: null, low: 'vendor-low' } } });
    assert.equal(plan.selected, 1);
    assert.equal(plan.changed, 0);
    assert.deepEqual(plan.ops, []);
  });
});
