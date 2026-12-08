import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { describe, test } from 'node:test';
import { BatchError } from '../core.js';
import { ModelBatchService } from '../service.js';
import { apply as mountPlugin, RPC_CHANNEL, RPC_ENDPOINT } from '../index.js';

// Zero-dependency, fully in-memory Host adapter. It never calls a real Context,
// reads the filesystem/environment, registers a live plugin, or opens a socket.
const NS = 'test-pi-ai-entry';
const PROVIDER = 'vendor.unit/route';
const OTHER = 'another-vendor';
const A = 'org/model.v1';
const B = 'org/model.v1-unselected';
const C = 'second/selected.v2';
const ACTOR = 'owner:synthetic-owner';
const TTL = 15 * 60 * 1000;
const SENTINELS = [
  'SYNTHETIC_ONLY_PROVIDER_SECRET', 'SYNTHETIC_ONLY_PROVIDER_HEADER',
  'SYNTHETIC_ONLY_MODEL_HEADER', 'SYNTHETIC_ONLY_OTHER_SECRET',
  'SYNTHETIC_ONLY_CREDENTIAL_REFERENCE', 'SYNTHETIC_ONLY_EXCEPTION_SECRET',
];
const clone = value => structuredClone(value);
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) freeze(entry);
    Object.freeze(value);
  }
  return value;
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  return {
    providers: {
      [PROVIDER]: {
        displayName: 'Synthetic provider', api: 'openai-completions',
        baseURL: 'https://synthetic.invalid/v1', apiKey: SENTINELS[0],
        headers: { Authorization: SENTINELS[1] },
        models: [
          { id: A, name: 'Alpha model', contextWindow: 4096, maxTokens: 1024, input: ['text'], reasoningEfforts: { off: null, low: 'keep-existing-low-wire' }, headers: { 'X-Model-Test': SENTINELS[2] } },
          { id: B, name: 'Do not edit', contextWindow: 8192, maxTokens: 2048, input: ['image'], reasoningEfforts: { high: 'untouched-high' } },
          { id: C, name: 'Charlie model', contextWindow: 16384, maxTokens: 2048, input: ['text'], reasoningEfforts: false },
        ],
      },
      [OTHER]: {
        displayName: 'Other provider', apiKey: { __jsExpr: SENTINELS[4] },
        headers: { Authorization: SENTINELS[3] },
        models: [{ id: A, name: 'Same ID, different provider', contextWindow: 2048, input: ['image'], maxTokens: 512 }],
      },
    },
  };
}
function catalogFixture() {
  const value = fixture();
  value.providers[PROVIDER].models = [];
  value.providers[PROVIDER].modelOverrides = {
    [A]: { maxTokens: 3072, headers: { 'X-Model-Test': SENTINELS[2] } },
    [B]: { contextWindow: 12288, input: ['image'], reasoningEfforts: { low: 'unselected-wire' } },
  };
  return value;
}
function code(expected) {
  return error => {
    assert.ok(error instanceof BatchError, `expected a safe BatchError, got ${error?.name}`);
    assert.equal(error.code, `model-batch/${expected}`);
    return true;
  };
}
function noSecrets(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const sentinel of SENTINELS) assert.equal(text.includes(sentinel), false, 'public output must not contain a synthetic secret/header marker');
}
function changedFields(before, after, path = []) {
  if (isDeepStrictEqual(before, after)) return [];
  if (path.length === 5) return [{ path, value: clone(after) }];
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].flatMap(key => changedFields(before?.[key], after?.[key], [...path, key]));
}
const JS = value => value !== null && typeof value === 'object' && Object.hasOwn(value, '__jsExpr');
function evaluated(value, evaluate) {
  if (JS(value)) return clone(evaluate(value.__jsExpr));
  if (Array.isArray(value)) return value.map(node => evaluated(node, evaluate));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, node]) => [key, evaluated(node, evaluate)]));
  return value;
}
function makeHost({ initial = fixture(), catalog = [A, B, C], declared = true, directories, revision = 7,
  evaluate = () => undefined } = {}) {
  let state = freeze(clone(initial));
  let currentRevision = revision;
  let mode = 'danger-full-access';
  let teardown;
  const hooks = {};
  const entry = { options: { name: '@deepseek-ai/dsh-llm-pi-ai', id: NS, get config() { return state; } } };
  const unrelated = { options: { name: 'unrelated-plugin', id: 'unrelated-entry' } };
  const effective = () => {
    const result = evaluated(state, evaluate);
    for (const route of Object.values(result.providers ?? {})) {
      if (!route || typeof route !== 'object') continue;
      delete route.apiKey;
      for (const row of [...(Array.isArray(route.models) ? route.models : []), ...Object.values(route.modelOverrides ?? {})]) {
        if (row && typeof row === 'object') row.input ??= [];
      }
    }
    return hooks.effective?.(result) ?? result;
  };
  const mutations = [], commits = [], descriptions = [], lookups = [], catalogReads = [], policyReads = [];
  const effects = [], rpcs = [], tools = [];
  const directory = directories ?? [PROVIDER, OTHER].map(provider => ({
    provider, displayName: provider, settingsNs: NS, settingsPath: ['providers', provider],
    declared: provider === PROVIDER ? declared : true,
  }));
  const ctx = {
    configEditor: {
      entries() {
        if (hooks.entries) hooks.entries();
        return [entry, unrelated];
      },
      async edit(target, transform) {
        assert.equal(target, entry, 'the ConfigEditor owns the original Loader entry');
        const mutation = { namespace: target.options.id, ops: [], expectedRevision: currentRevision };
        mutations.push(mutation);
        if (hooks.beforeMutate) await hooks.beforeMutate();
        if (hooks.reject) throw hooks.reject;
        const draft = transform(clone(state), {});
        mutation.ops = changedFields(state, draft);
        if (hooks.validateDraft) hooks.validateDraft(draft);
        if (hooks.afterAdmission) await hooks.afterAdmission();
        if (hooks.skipCommit) return;
        state = freeze(draft);
        currentRevision += 1;
        commits.push(freeze({ revision: currentRevision, value: state }));
        if (hooks.afterCommit) hooks.afterCommit();
      },
    },
    settings: {
      describe(options) {
        assert.deepEqual(options, { redactSecrets: true }, 'every descriptor read must request redaction');
        if (hooks.describe) hooks.describe();
        const snapshot = freeze({ ns: NS, revision: currentRevision, value: effective(), schema: {}, autoGenerate: true, applies: 'live' });
        descriptions.push(snapshot);
        return [snapshot, freeze({ ns: 'unrelated-entry', revision: 1, value: {}, schema: {}, applies: 'live' })];
      },
      mutate() { assert.fail('settings.mutate has no cancellation gate inside the native queue'); },
      update() { assert.fail('must not merge whole arrays or restate redacted secrets'); },
      replace() { assert.fail('must not replace a whole settings form'); },
    },
    llm: {
      listConfigurableProviders() { return freeze(clone(directory)); },
      listModels() { assert.fail('editing must not depend on inference credentials'); },
      async discoverModels(namespace, request, signal) {
        assert.equal(namespace, NS);
        assert.deepEqual(request, { provider: PROVIDER });
        assert.ok(signal instanceof AbortSignal);
        catalogReads.push({ namespace, request, signal });
        if (hooks.discover) return hooks.discover(namespace, request, signal);
        return freeze(catalog.map(item => typeof item === 'string' ? { id: item, name: `Catalog ${item}` } : clone(item)));
      },
      async resolveModelInfo(provider, id, signal) {
        lookups.push({ provider, id, signal });
        const route = effective().providers[provider];
        const raw = Array.isArray(route?.models) && route.models.length
          ? route.models.find(model => model?.id === id) ?? {}
          : route?.modelOverrides?.[id] ?? {};
        const configured = raw.reasoningEfforts;
        const effortIds = configured === false ? [] : configured && typeof configured === 'object' && Object.keys(configured).length ? Object.keys(configured) : ['low', 'high'];
        const resolved = freeze({
          provider, id, name: raw.name ?? `Resolved ${id}`,
          context: { contextWindow: raw.contextWindow ?? 65536 }, defaultMaxTokens: raw.maxTokens ?? 2048,
          inputModalities: clone(raw.input?.length ? raw.input : (route?.defaultInput ?? ['text'])),
          reasoning: { efforts: effortIds.map(effort => ({ id: effort, name: effort })) },
        });
        return hooks.resolve ? hooks.resolve(provider, id, signal, resolved) : resolved;
      },
    },
    sandboxPolicy: {
      resolve(request) {
        policyReads.push(request);
        if (hooks.policy) hooks.policy();
        assert.deepEqual(Object.keys(request), ['session'], 'tool must not override sandbox mode to escalate');
        return { mode, workspaceRoot: '/synthetic-only' };
      },
    },
    approvals: { policy: 'never', request() { assert.fail('tool must not request approval/escalation'); } },
    connection: {
      rpc: {
        handle(channel, handler) {
          const registration = { channel, handler, active: true };
          rpcs.push(registration);
          return async () => { registration.active = false; };
        },
      },
    },
    tools: {
      register(definition) {
        const registration = { definition, active: true };
        tools.push(registration);
        return () => { registration.active = false; };
      },
    },
    effect(factory) {
      const disposer = factory();
      assert.equal(typeof disposer, 'function');
      effects.push(disposer);
      return disposer;
    },
  };
  return {
    ctx, hooks, mutations, commits, descriptions, lookups, catalogReads, policyReads, effects, rpcs, tools,
    get state() { return state; }, get revision() { return currentRevision; },
    setMode(next) { mode = next; },
    change(update, { bumpRevision = true } = {}) {
      const draft = clone(state);
      update(draft);
      state = freeze(draft);
      if (bumpRevision) currentRevision += 1;
    },
    mount() { mountPlugin(ctx); return this; },
    dispose() {
      teardown ??= (async () => { for (const disposer of [...effects].reverse()) await disposer(); })();
      return teardown;
    },
  };
}
function setup(t, options = {}, serviceOptions) {
  const host = makeHost(options);
  const service = new ModelBatchService(host.ctx, serviceOptions);
  t.after(() => service.dispose());
  return { host, service, call: (request, extras = {}) => service.dispatch(request, { actor: ACTOR, ...extras }) };
}
function mounted(t, options) {
  const host = makeHost(options).mount();
  t.after(() => host.dispose());
  return host;
}
const requestPreview = (revision, patch = { contextWindow: '128K' }, models = [A, C]) => ({
  action: 'preview', provider: PROVIDER, revision, patch, models,
});
function peer(kind = 'owner', id = 'synthetic-owner') {
  const aborter = new AbortController();
  return { id, principal: { kind }, signal: aborter.signal, dispose: async () => aborter.abort() };
}
function execution(id = 'synthetic-agent') {
  return { agent: { id, session: { id: `${id}-session`, approvalPolicy: 'never' } }, signal: new AbortController().signal };
}
const rpc = (host, request, owner = peer(), signal = new AbortController().signal) => host.rpcs[0].handler(RPC_ENDPOINT, request, signal, owner);
const tool = host => host.tools[0].definition;

describe('Host ModelBatchService: immutable snapshots and precise native commits', () => {
  test('providers/list expose public model fields only and request redacted descriptors', async t => {
    const { host, call } = setup(t);
    const missing = await call({ action: 'providers' });
    assert.equal(missing.toolbar, null, 'a missing web entry is not reported as compatible');
    const health = { version: 'fixture', compatible: true, degraded: false, transformed: 2, lastError: null };
    host.ctx.bail = event => { assert.equal(event, 'model-batch/toolbar-health'); return health; };
    const providers = await call({ action: 'providers' });
    assert.deepEqual(providers.toolbar, health);
    assert.deepEqual(providers.providers.map(entry => entry.id), [PROVIDER, OTHER]);
    const list = await call({ action: 'list', provider: PROVIDER });
    assert.equal(list.revision, 7);
    assert.deepEqual(list.models.map(model => model.id), [A, B, C]);
    assert.ok(list.models.every(model => !Object.hasOwn(model, 'raw') && !Object.hasOwn(model, 'headers') && !Object.hasOwn(model, 'editPath')));
    assert.equal(host.mutations.length, 0);
    assert.equal(host.catalogReads.length, 0);
    noSecrets(providers); noSecrets(list);
  });
  test('preview is read-only; one apply commits all selected fields without touching any others', async t => {
    const { host, call } = setup(t);
    const before = host.state;
    const list = await call({ action: 'list', provider: PROVIDER });
    const describedBefore = host.descriptions[0];
    const patch = freeze({ contextWindow: '128K', input: ['image', 'text'], reasoning: { mode: 'hide' } });
    const plan = await call(requestPreview(list.revision, patch));
    assert.equal(plan.selected, 2);
    assert.equal(plan.changed, 2);
    assert.equal(host.state, before);
    assert.equal(host.revision, list.revision);
    assert.equal(host.mutations.length, 0);
    assert.equal(plan.ops, undefined);
    assert.equal(plan.fingerprint, undefined);
    noSecrets(plan);
    const saved = await call({ action: 'apply', planId: plan.planId });
    assert.equal(saved.status, 'saved');
    assert.equal(saved.fields, 5, 'the second selected model is already hidden, so do not rewrite that no-op field');
    assert.equal(saved.revision, list.revision + 1);
    assert.equal(host.mutations.length, 1);
    assert.equal(host.commits.length, 1);
    const mutation = host.mutations[0];
    assert.equal(mutation.expectedRevision, list.revision);
    assert.deepEqual(mutation.ops.map(op => op.path), [
      ...['contextWindow', 'input', 'reasoningEfforts'].map(field => ['providers', PROVIDER, 'models', '0', field]),
      ...['contextWindow', 'input'].map(field => ['providers', PROVIDER, 'models', '2', field]),
    ]);
    const expected = clone(before);
    for (const index of [0, 2]) Object.assign(expected.providers[PROVIDER].models[index], { contextWindow: 131072, input: ['text', 'image'], reasoningEfforts: false });
    assert.deepEqual(host.state, expected, 'all unedited fields, credentials, headers, unselected models and other providers must remain identical');
    assert.equal(before.providers[PROVIDER].models[0].contextWindow, 4096);
    assert.equal(describedBefore.value.providers[PROVIDER].models[0].contextWindow, 4096);
    assert.ok(Object.isFrozen(describedBefore.value.providers[PROVIDER].models));
    noSecrets(saved); noSecrets(mutation.ops);
  });
  test('context-only edits preserve every other selected-model field', async t => {
    const { host, call } = setup(t);
    const before = clone(host.state);
    const plan = await call(requestPreview(host.revision, { contextWindow: '64K' }, [A]));
    await call({ action: 'apply', planId: plan.planId });
    before.providers[PROVIDER].models[0].contextWindow = 65536;
    assert.deepEqual(host.state, before);
    assert.deepEqual(host.mutations[0].ops.map(op => op.path.at(-1)), ['contextWindow']);
  });
  test('catalog overrides preserve arrays/maps and treat dotted/slashed model IDs as opaque keys', async t => {
    const { host, call } = setup(t, { initial: catalogFixture(), declared: false });
    const before = clone(host.state);
    const list = await call({ action: 'list', provider: PROVIDER });
    assert.ok(list.models.every(model => model.source === 'catalog'));
    const plan = await call(requestPreview(list.revision, { contextWindow: '1M', input: ['text', 'image'], reasoning: { mode: 'replace', efforts: { off: null, high: 'new-high' } } }));
    await call({ action: 'apply', planId: plan.planId });
    assert.equal(host.mutations.length, 1);
    assert.ok(host.mutations[0].ops.every(op => op.path.length === 5 && op.path[2] === 'modelOverrides' && [A, C].includes(op.path[3])));
    for (const id of [A, C]) {
      before.providers[PROVIDER].modelOverrides[id] ??= {};
      Object.assign(before.providers[PROVIDER].modelOverrides[id], { contextWindow: 1048576, input: ['text', 'image'], reasoningEfforts: { off: null, high: 'new-high' } });
    }
    assert.deepEqual(host.state, before);
    assert.deepEqual(host.state.providers[PROVIDER].models, []);
    assert.equal(Object.hasOwn(host.state.providers[PROVIDER].modelOverrides, 'org'), false);
  });
  test('append is lossless, while inherited unknown wire maps reject only genuinely new IDs', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision, { reasoning: { mode: 'append', efforts: { off: 'ignored', low: 'ignored', high: 'new-high' } } }, [A]));
    await call({ action: 'apply', planId: plan.planId });
    assert.deepEqual(host.state.providers[PROVIDER].models[0].reasoningEfforts, { off: null, low: 'keep-existing-low-wire', high: 'new-high' });
    const inherited = setup(t, { initial: catalogFixture(), declared: false });
    await assert.rejects(inherited.call(requestPreview(inherited.host.revision, { reasoning: { mode: 'append', efforts: { medium: 'new-medium' } } }, [A])), code('inherited-efforts'));
    const noChange = await inherited.call(requestPreview(inherited.host.revision, { reasoning: { mode: 'append', efforts: { low: 'ignored', high: 'ignored' } } }, [A]));
    assert.equal(noChange.changed, 0);
    assert.equal((await inherited.call({ action: 'apply', planId: noChange.planId })).status, 'no-change');
    assert.equal(inherited.host.mutations.length, 0);
  });
  test('no selection, repeated IDs, unknown IDs and another provider ID never mutate', async t => {
    const { host, call } = setup(t);
    for (const [models, expected] of [[[], 'invalid-targets'], [[A, A], 'invalid-targets'], [['org/model'], 'unknown-model'], [['unknown'], 'unknown-model']]) {
      await assert.rejects(call(requestPreview(host.revision, { input: ['image'] }, models)), code(expected));
    }
    await assert.rejects(call({ action: 'list', provider: 'unknown-provider' }), code('unknown-provider'));
    await assert.rejects(call({ ...requestPreview(host.revision), providers: [PROVIDER, OTHER] }), code('invalid-input'));
    assert.equal(host.mutations.length, 0);
  });
  test('duplicate configured IDs or expression rows reject; unrelated healthy models remain editable', async t => {
    const initial = fixture();
    initial.providers[PROVIDER].models.push(clone(initial.providers[PROVIDER].models[0]));
    const { host, call } = setup(t, { initial });
    const list = await call({ action: 'list', provider: PROVIDER });
    assert.ok(list.models.filter(model => model.id === A).every(model => model.error));
    await assert.rejects(call(requestPreview(list.revision, { contextWindow: 9999 }, [A])), code('invalid-model'));
    const valid = await call(requestPreview(list.revision, { contextWindow: 9999 }, [C]));
    assert.equal(valid.changed, 1);
    const expression = catalogFixture();
    expression.providers[PROVIDER].modelOverrides[A] = { __jsExpr: SENTINELS[5] };
    const other = setup(t, { initial: expression, declared: false,
      evaluate: text => text === SENTINELS[5] ? { contextWindow: 8192 } : undefined });
    const described = await other.call({ action: 'list', provider: PROVIDER });
    noSecrets(described);
    await assert.rejects(other.call(requestPreview(other.host.revision, { contextWindow: 9999 }, [A])), code('invalid-model'));
    assert.equal(host.mutations.length + other.host.mutations.length, 0);
  });
  test('generated model arrays and empty custom-provider definitions fail safely', async t => {
    const generated = fixture();
    generated.providers[PROVIDER].models = { __jsExpr: SENTINELS[5] };
    const one = setup(t, { initial: generated });
    await assert.rejects(one.call({ action: 'list', provider: PROVIDER }), code('unsupported'));
    const empty = setup(t, { initial: catalogFixture(), declared: true });
    await assert.rejects(empty.call({ action: 'list', provider: PROVIDER }), code('empty-models'));
    assert.equal(one.host.mutations.length + empty.host.mutations.length, 0);
  });
  test('model input displayed as inherited when schema supplies [] and does not materialize other fields', async t => {
    const initial = fixture(), route = initial.providers[PROVIDER];
    route.defaultInput = ['image'];
    delete route.models[0].input;
    route.models[2].input = [];
    const { host, call } = setup(t, { initial });
    const list = await call({ action: 'list', provider: PROVIDER });
    assert.deepEqual(list.models.find(row => row.id === A).input, ['image']);
    const plan = await call(requestPreview(list.revision, { input: ['text'] }));
    assert.ok(plan.changes.every(row => isDeepStrictEqual(row.fields[0].before, { inherited: true, current: ['image'] })));
    await call({ action: 'apply', planId: plan.planId });
    const expected = clone(initial);
    for (const index of [0, 2]) expected.providers[PROVIDER].models[index].input = ['text'];
    assert.deepEqual(host.state, expected);
  });
  test('protocol is taken from the literal route, exact installed model, or a shared catalog API, never the ID text', async t => {
    const initial = fixture();
    delete initial.providers[PROVIDER].api;
    const opts = { initial, declared: false };
    const mixed = setup(t, opts, { getBuiltinModels: () => [{ id: A, api: 'google-generative-ai' }, { id: B, api: 'openai-responses' }] });
    const request = { action: 'list', provider: PROVIDER };
    assert.deepEqual((await mixed.call(request)).models.map(row => row.api), ['google-generative-ai', 'openai-responses', null]);
    const uniform = setup(t, opts, { getBuiltinModels: () => [{ id: A, api: 'google-generative-ai' }] });
    assert.deepEqual((await uniform.call(request)).models.map(row => row.api), Array(3).fill('google-generative-ai'));
    const explicit = setup(t, { ...opts, initial: fixture() }, { getBuiltinModels: () => [{ id: A, api: 'google-generative-ai' }] });
    assert.ok((await explicit.call(request)).models.every(row => row.api === 'openai-completions'));
    const unavailable = setup(t, opts, { getBuiltinModels() { throw new Error(SENTINELS[5]); } });
    assert.ok((await unavailable.call(request)).models.every(row => row.api === null));
  });
  test('readable computed identities or selected fields do not create a mixed partial plan', async t => {
    const initial = fixture();
    const models = initial.providers[PROVIDER].models;
    models[1].id = { __jsExpr: 'computed-id-fixture' };
    models[2].input = [{ __jsExpr: 'computed-input-fixture' }];
    models[0].headers['X-Model-Test'] = { __jsExpr: 'private-header-fixture' };
    const { host, call } = setup(t, { initial, evaluate: text => ({
      'computed-id-fixture': B, 'computed-input-fixture': 'image', 'private-header-fixture': SENTINELS[2],
    })[text] });
    const list = await call({ action: 'list', provider: PROVIDER });
    assert.equal(list.models.find(row => row.id === B).error, '配置由表达式生成，暂不能安全修改。');
    noSecrets(list);
    const before = host.state;
    for (const [models, patch] of [[[A, B], { contextWindow: 9999 }], [[A, C], { input: ['text'] }]]) {
      await assert.rejects(call(requestPreview(list.revision, patch, models)), code('invalid-model'));
    }
    assert.equal(host.mutations.length, 0);
    assert.equal(host.state, before);
    const ok = await call(requestPreview(list.revision, { contextWindow: 9999 }, [A, C]));
    await call({ action: 'apply', planId: ok.planId });
    assert.deepEqual(host.state.providers[PROVIDER].models[0].headers, models[0].headers);
    assert.deepEqual(host.state.providers[PROVIDER].models[2].input, models[2].input);
  });
  test('listing supports search/page boundaries without broadening model selection', async t => {
    const { host, call } = setup(t);
    const first = await call({ action: 'list', provider: PROVIDER, limit: 2 });
    assert.deepEqual(first.models.map(model => model.id), [A, B]);
    assert.equal(first.nextOffset, 2);
    const last = await call({ action: 'list', provider: PROVIDER, offset: first.nextOffset, limit: 2 });
    assert.deepEqual(last.models.map(model => model.id), [C]);
    assert.equal(last.nextOffset, null);
    const search = await call({ action: 'list', provider: PROVIDER, search: 'CHARLIE' });
    assert.deepEqual(search.models.map(model => model.id), [C]);
    assert.equal(search.total, 3);
    assert.equal(search.totalMatching, 1);
    assert.equal((await call({ action: 'list', provider: PROVIDER, offset: 100 })).models.length, 0);
    assert.equal(host.mutations.length, 0);
  });
});

describe('plan lifetime, CAS conflicts, failures, and concurrency', () => {
  test('saved plans are idempotent, including response mutation and unrelated later revisions', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision));
    const first = await call({ action: 'apply', planId: plan.planId });
    const expected = clone(first);
    first.status = 'caller-modified';
    host.change(value => { value.providers[OTHER].displayName = 'External change'; });
    const again = await call({ action: 'apply', planId: plan.planId });
    assert.deepEqual(again, expected);
    assert.equal(host.mutations.length, 1);
  });
  test('REGRESSION: no-change plans cache their result across unrelated later revisions', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision, { contextWindow: 4096 }, [A]));
    const first = await call({ action: 'apply', planId: plan.planId });
    assert.equal(first.status, 'no-change');
    host.change(value => { value.providers[OTHER].displayName = 'External change'; });
    assert.deepEqual(await call({ action: 'apply', planId: plan.planId }), first);
    assert.equal(host.mutations.length, 0);
  });
  test('other actors, expiry at the TTL boundary, restart, and disposed service reject old plans', async t => {
    let now = Date.UTC(2026, 0, 1);
    const { host, service, call } = setup(t, {}, { now: () => now });
    const plan = await call(requestPreview(host.revision));
    await assert.rejects(call({ action: 'apply', planId: plan.planId }, { actor: 'owner:someone-else' }), code('expired-plan'));
    now += TTL;
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('expired-plan'));
    const restarted = new ModelBatchService(host.ctx);
    t.after(() => restarted.dispose());
    await assert.rejects(restarted.dispatch({ action: 'apply', planId: plan.planId }, { actor: ACTOR }), code('expired-plan'));
    await service.dispose();
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('disposed'));
    assert.equal(host.mutations.length, 0);
  });
  test('missing actor cannot read or mutate shared configuration', async t => {
    const { host, service } = setup(t);
    for (const actor of [undefined, '', null]) await assert.rejects(service.dispatch({ action: 'providers' }, { actor }), code('access-denied'));
    assert.equal(host.descriptions.length, 0);
  });
  for (const bumpRevision of [true, false]) {
    test(`${bumpRevision ? 'revision' : 'fingerprint without revision'} conflicts reject before native mutation`, async t => {
      const { host, call } = setup(t);
      const plan = await call(requestPreview(host.revision));
      host.change(value => { value.providers[PROVIDER].models[1].contextWindow += 1; }, { bumpRevision });
      const external = host.state;
      await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('conflict'));
      assert.equal(host.mutations.length, 0);
      assert.equal(host.state, external);
    });
  }
  test('stale preview revisions and changes while resolving snapshots never create a writable plan', async t => {
    const { host, call } = setup(t);
    await assert.rejects(call(requestPreview(host.revision - 1)), code('conflict'));
    const entered = deferred(), release = deferred();
    host.hooks.resolve = async (_p, _id, _signal, resolved) => { entered.resolve(); await release.promise; return resolved; };
    const pending = call(requestPreview(host.revision));
    const rejection = assert.rejects(pending, code('conflict'));
    await entered.promise;
    host.change(value => { value.providers[PROVIDER].displayName = 'Changed during lookup'; });
    release.resolve();
    await rejection;
    assert.equal(host.mutations.length, 0);
  });
  test('native CAS catches a race after the service preflight without partial writes', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision));
    const entered = deferred(), release = deferred();
    host.hooks.beforeMutate = async () => { entered.resolve(); await release.promise; };
    const pending = call({ action: 'apply', planId: plan.planId });
    const rejection = assert.rejects(pending, code('conflict'));
    await entered.promise;
    host.change(value => { value.providers[OTHER].displayName = 'Concurrent writer'; });
    const external = host.state;
    release.resolve();
    await rejection;
    assert.equal(host.mutations.length, 1);
    assert.equal(host.commits.length, 0);
    assert.equal(host.state, external);
  });
  test('host validation rejection is explicit and never retried or partially loop-committed', async t => {
    const { host, call } = setup(t);
    const before = host.state;
    const plan = await call(requestPreview(host.revision));
    host.hooks.validateDraft = () => { throw new Error(SENTINELS[5]); };
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), error => { noSecrets(error.message); return code('host-rejected')(error); });
    assert.equal(host.mutations.length, 1);
    assert.equal(host.mutations[0].ops.length, 2, 'all selected models arrive in one atomic native call');
    assert.equal(host.commits.length, 0);
    assert.equal(host.state, before);
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('invalid-plan'));
    assert.equal(host.mutations.length, 1);
  });
  test('a fulfilled mutation with mismatching readback fails verification and poisons that plan', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision));
    host.hooks.skipCommit = true;
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('verify-failed'));
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('invalid-plan'));
    assert.equal(host.mutations.length, 1);
    assert.equal(host.commits.length, 0);
  });
  test('same readback values at the same indices are not success if model identities changed', async t => {
    const { host, call } = setup(t);
    const preview = await call(requestPreview(host.revision));
    host.hooks.afterCommit = () => { host.hooks.effective = value => {
      value.providers[PROVIDER].models[0].id = 'replaced-during-native-reload';
      return value;
    }; };
    const request = { action: 'apply', planId: preview.planId };
    await assert.rejects(call(request), code('verify-failed'));
    await assert.rejects(call(request), code('invalid-plan'));
    assert.equal(host.commits.length, 1);
  });
  test('queued plan cannot start if its TTL expires before native admission', async t => {
    let now = 0;
    const { host, call } = setup(t, {}, { now: () => now });
    const plan = await call(requestPreview(host.revision));
    host.hooks.beforeMutate = async () => { now += TTL; };
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('expired-plan'));
    assert.equal(host.commits.length, 0);
  });
  test('preview response objects cannot alter the stored commit plan', async t => {
    const { host, call } = setup(t);
    const preview = await call(requestPreview(host.revision, { input: ['text', 'image'] }, [A]));
    preview.changes[0].fields[0].after[0] = 'bogus';
    await call({ action: 'apply', planId: preview.planId });
    assert.deepEqual(host.state.providers[PROVIDER].models[0].input, ['text', 'image']);
  });
  test('a host error after committing is not silently retried and reports a revision conflict', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision));
    host.hooks.afterCommit = () => { throw new Error(SENTINELS[5]); };
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('conflict'));
    await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('invalid-plan'));
    assert.equal(host.mutations.length, 1);
    assert.equal(host.commits.length, 1);
  });
  test('simultaneous apply on the same plan is rejected as busy, then replay is idempotent', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision));
    const entered = deferred(), release = deferred();
    host.hooks.beforeMutate = async () => { entered.resolve(); await release.promise; };
    const first = call({ action: 'apply', planId: plan.planId });
    await entered.promise;
    try {
      await assert.rejects(call({ action: 'apply', planId: plan.planId }), code('busy'));
      assert.equal(host.mutations.length, 1);
    } finally { release.resolve(); }
    const saved = await first;
    assert.deepEqual(await call({ action: 'apply', planId: plan.planId }), saved);
    assert.equal(host.mutations.length, 1);
  });
  test('cancellation before commit rejects all operations without mutation', async t => {
    const { host, call } = setup(t);
    const plan = await call(requestPreview(host.revision));
    const aborter = new AbortController(); aborter.abort();
    for (const request of [{ action: 'providers' }, { action: 'list', provider: PROVIDER }, requestPreview(host.revision), { action: 'apply', planId: plan.planId }]) {
      await assert.rejects(call(request, { signal: aborter.signal }), error => error.name === 'AbortError');
    }
    assert.equal(host.mutations.length, 0);
  });
});

describe('apply(ctx) adapters: owner-only RPC, Full-access tool, effects and redaction', () => {
  test('registers exact RPC/tool definitions and tears every effect down', async t => {
    const host = mounted(t);
    assert.equal(host.effects.length, 3);
    assert.equal(RPC_CHANNEL, '/model-batch');
    assert.equal(host.rpcs[0].channel, RPC_CHANNEL);
    const unknown = await host.rpcs[0].handler(`${RPC_ENDPOINT}/extra`, { action: 'providers' }, new AbortController().signal, peer());
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error.code, 'model-batch/not-found');
    assert.equal(host.descriptions.length, 0);
    assert.equal(tool(host).name, 'model_batch_config');
    assert.equal(tool(host).deferLoading, true);
    assert.equal(tool(host).isConcurrencySafe({ action: 'apply' }), false);
    assert.equal(tool(host).isConcurrencySafe({ action: 'preview' }), true);
    assert.equal(tool(host).presentCall({ action: 'apply' }).kind, 'edit');
    assert.equal(tool(host).parameters.additionalProperties, false);
    await host.dispose();
    assert.equal(host.rpcs[0].active, false);
    assert.equal(host.tools[0].active, false);
    await assert.rejects(tool(host).execute({ action: 'providers' }, execution()), code('disposed'));
  });
  test('RPC denies missing/non-owner/disposed peers before reading any configuration', async t => {
    const host = mounted(t);
    const disposed = peer(); await disposed.dispose();
    for (const owner of [null, peer('guest'), peer('agent'), peer('session'), disposed]) {
      const result = await host.rpcs[0].handler(RPC_ENDPOINT, { action: 'providers' }, new AbortController().signal, owner);
      assert.equal(result.ok, false);
      assert.equal(result.error.code, 'model-batch/access-denied');
      noSecrets(result);
    }
    assert.equal(host.descriptions.length, 0);
    assert.equal(host.mutations.length, 0);
  });
  test('RPC and agenttool share exact plan and native mutation semantics', async t => {
    const ui = mounted(t), agent = mounted(t), owner = peer(), exec = execution();
    const patch = { contextWindow: '128K', input: ['text', 'image'], reasoning: { mode: 'replace', efforts: { off: null, high: 'provider-high' } } };
    const listedUI = await rpc(ui, { action: 'list', provider: PROVIDER }, owner);
    const listedTool = await tool(agent).execute({ action: 'list', provider: PROVIDER }, exec);
    assert.equal(listedUI.ok, true);
    assert.deepEqual(listedUI.value, listedTool);
    const previewUI = await rpc(ui, requestPreview(listedUI.value.revision, patch), owner);
    const previewTool = await tool(agent).execute(requestPreview(listedTool.revision, patch), exec);
    assert.equal(previewUI.ok, true);
    assert.deepEqual(previewUI.value.changes, previewTool.changes);
    assert.deepEqual(previewUI.value.warnings, previewTool.warnings);
    const savedUI = await rpc(ui, { action: 'apply', planId: previewUI.value.planId }, owner);
    const savedTool = await tool(agent).execute({ action: 'apply', planId: previewTool.planId }, exec);
    assert.equal(savedUI.ok, true);
    assert.deepEqual(savedUI.value, savedTool);
    assert.deepEqual(ui.state, agent.state);
    assert.deepEqual(ui.mutations, agent.mutations);
    noSecrets(savedUI); noSecrets(tool(agent).output.render({}, savedTool));
    assert.equal(agent.policyReads[0].session, exec.agent.session);
  });
  test('RPC plans are bound to exact owner peer, not another peer or agent tool', async t => {
    const host = mounted(t), original = peer('owner', 'one'), other = peer('owner', 'two');
    const plan = await rpc(host, requestPreview(host.revision), original);
    assert.equal(plan.ok, true);
    const otherResult = await rpc(host, { action: 'apply', planId: plan.value.planId }, other);
    assert.equal(otherResult.ok, false);
    assert.equal(otherResult.error.code, 'model-batch/expired-plan');
    await assert.rejects(tool(host).execute({ action: 'apply', planId: plan.value.planId }, execution('one')), code('expired-plan'));
    assert.equal(host.mutations.length, 0);
  });
  for (const mode of ['read-only', 'workspace-write']) {
    test(`tool apply denies ${mode} even when approval policy is never, and rechecks Full access per call`, async t => {
      const host = mounted(t), exec = execution();
      host.setMode(mode);
      const list = await tool(host).execute({ action: 'list', provider: PROVIDER }, exec);
      const plan = await tool(host).execute(requestPreview(list.revision), exec);
      await assert.rejects(tool(host).execute({ action: 'apply', planId: plan.planId }, exec), code('access-denied'));
      assert.equal(host.mutations.length, 0);
      assert.equal(host.policyReads.length, 1);
      host.setMode('danger-full-access');
      assert.equal((await tool(host).execute({ action: 'apply', planId: plan.planId }, exec)).status, 'saved');
      assert.equal(host.policyReads.length, 3, 'Full access is also rechecked at the commit boundary');
      assert.ok(host.policyReads.every(request => request.session === exec.agent.session));
      assert.equal(host.mutations.length, 1);
    });
  }
  test('tool without a bound session cannot apply even under a Full-access default', async t => {
    const host = mounted(t);
    for (const exec of [{ signal: new AbortController().signal }, { agent: { id: 'unbound' }, signal: new AbortController().signal }]) {
      await assert.rejects(tool(host).execute({ action: 'apply', planId: '12345678-1234-4234-8234-123456789abc' }, exec), code('access-denied'));
    }
    assert.equal(host.mutations.length, 0);
  });
  test('tool defaults to 100 rows, supports explicit limits, and returns continuation offsets', async t => {
    const initial = fixture();
    initial.providers[PROVIDER].models = Array.from({ length: 105 }, (_, index) => ({ id: `model-${index}`, name: `Synthetic ${index}`, contextWindow: 4096, input: ['text'] }));
    const host = mounted(t, { initial }), exec = execution();
    const args = freeze({ action: 'list', provider: PROVIDER });
    const first = await tool(host).execute(args, exec);
    assert.equal(first.models.length, 100);
    assert.equal(first.nextOffset, 100);
    assert.equal(first.totalMatching, 105);
    const last = await tool(host).execute({ ...args, offset: first.nextOffset }, exec);
    assert.equal(last.models.length, 5);
    assert.equal(last.nextOffset, null);
    assert.equal((await tool(host).execute({ ...args, limit: 7 }, exec)).models.length, 7);
    assert.equal(host.mutations.length, 0);
  });
  test('RPC maps generic adapter failures to safe structured errors', async t => {
    const host = mounted(t);
    host.hooks.describe = () => { throw new Error(SENTINELS[5]); };
    const result = await rpc(host, { action: 'providers' });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'model-batch/internal');
    assert.deepEqual(result.error.details, {});
    noSecrets(result);
  });
  test('REGRESSION: tool sanitizes unknown describe/entry/policy errors instead of leaking headers', async t => {
    for (const boundary of ['describe', 'entries', 'policy']) {
      const host = mounted(t);
      host.hooks[boundary] = () => { throw new Error(SENTINELS[5]); };
      const request = boundary === 'policy' ? { action: 'apply', planId: '12345678-1234-4234-8234-123456789abc' } : { action: 'providers' };
      await assert.rejects(tool(host).execute(request, execution()), error => {
        noSecrets(`${error.message}\n${error.stack}`);
        assert.equal(error.cause, undefined);
        return code('internal')(error);
      });
      assert.equal(host.mutations.length, 0);
    }
  });
  test('catalog failures and explicit metadata failures never echo adapter secrets', async t => {
    const catalog = mounted(t, { initial: catalogFixture(), declared: false });
    catalog.hooks.discover = () => { throw new Error(SENTINELS[5]); };
    const result = await rpc(catalog, { action: 'list', provider: PROVIDER });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'model-batch/catalog-unavailable');
    noSecrets(result);
    const explicit = mounted(t);
    explicit.hooks.resolve = () => { throw new Error(SENTINELS[5]); };
    const fallback = await tool(explicit).execute({ action: 'list', provider: PROVIDER }, execution());
    assert.equal(fallback.models.length, 3);
    assert.equal(fallback.models[0].contextWindow, 4096);
    noSecrets(fallback);
  });
  test('tool loses write authority if session access drops before native admission', async t => {
    const host = mounted(t), exec = execution();
    const plan = await tool(host).execute(requestPreview(host.revision), exec);
    host.hooks.beforeMutate = async () => { host.setMode('workspace-write'); };
    await assert.rejects(tool(host).execute({ action: 'apply', planId: plan.planId }, exec), code('access-denied'));
    assert.equal(host.policyReads.length, 2);
    assert.equal(host.commits.length, 0);
  });
  test('catalog discovery observes RPC cancellation, not just the later model lookups', async t => {
    const host = mounted(t, { initial: catalogFixture(), declared: false });
    const entered = deferred(), aborter = new AbortController();
    host.hooks.discover = (_namespace, _request, signal) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      entered.resolve();
    });
    const pending = rpc(host, { action: 'list', provider: PROVIDER }, peer(), aborter.signal);
    await entered.promise;
    aborter.abort();
    const response = await pending;
    assert.equal(response.error.code, 'model-batch/cancelled');
    assert.equal(host.lookups.length, 0);
    assert.equal(host.mutations.length, 0);
  });
  test('RPC cancellation and mid-flight peer disposal stop lookups without writing', async t => {
    const host = mounted(t), owner = peer(), entered = deferred();
    host.hooks.resolve = (_p, _id, signal) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      entered.resolve();
    });
    const pending = rpc(host, requestPreview(host.revision), owner);
    await entered.promise;
    await owner.dispose();
    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'model-batch/cancelled');
    assert.equal(host.mutations.length, 0);
    noSecrets(result);
  });
  test('plugin unload cancels pending reads, clears plans, and rejects retained adapters', async t => {
    const host = mounted(t), entered = deferred();
    host.hooks.resolve = (_p, _id, signal) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      entered.resolve();
    });
    const pending = rpc(host, requestPreview(host.revision));
    await entered.promise;
    await host.dispose();
    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'model-batch/cancelled');
    assert.equal(host.rpcs[0].active, false);
    assert.equal(host.tools[0].active, false);
    const retained = await rpc(host, { action: 'providers' });
    assert.equal(retained.ok, false);
    assert.equal(retained.error.code, 'model-batch/disposed');
    assert.equal(host.mutations.length, 0);
  });
  test('unload returns before a queued native edit and cancels it before changing configuration', { timeout: 2000 }, async t => {
    const host = mounted(t), exec = execution();
    const plan = await tool(host).execute(requestPreview(host.revision), exec);
    const entered = deferred(), release = deferred();
    host.hooks.beforeMutate = async () => { entered.resolve(); await release.promise; };
    const pending = tool(host).execute({ action: 'apply', planId: plan.planId }, exec);
    const rejected = assert.rejects(pending, code('cancelled'));
    await entered.promise;
    const state = host.state;
    try {
      await host.dispose();
      await assert.rejects(tool(host).execute({ action: 'providers' }, exec), code('disposed'));
      assert.equal(host.commits.length, 0);
    } finally { release.resolve(); }
    await rejected;
    assert.equal(host.state, state);
    assert.equal(host.mutations.length, 1);
    assert.equal(host.mutations[0].ops.length, 0);
    assert.equal(host.commits.length, 0);
    assert.equal(host.rpcs[0].active, false);
    assert.equal(host.tools[0].active, false);
  });
  test('unload does not turn an admitted native transaction into a false cancellation or rollback', { timeout: 2000 }, async t => {
    const host = mounted(t), exec = execution();
    const plan = await tool(host).execute(requestPreview(host.revision), exec);
    const entered = deferred(), release = deferred();
    host.hooks.afterAdmission = async () => { entered.resolve(); await release.promise; };
    const pending = tool(host).execute({ action: 'apply', planId: plan.planId }, exec);
    await entered.promise;
    try {
      await host.dispose();
      assert.equal(host.commits.length, 0);
    } finally { release.resolve(); }
    assert.equal((await pending).status, 'saved');
    assert.equal(host.mutations.length, 1);
    assert.equal(host.commits.length, 1);
  });
});
