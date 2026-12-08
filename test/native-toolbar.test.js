import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { NATIVE_PACKAGE, SUPPORTED_BUILDS, TOOLBAR_SLOT, buildNativeToolbar, executable, isSupportedBuild, sha256, transformNativeCombo } from '../native-toolbar.js';
import { apply as installBridge } from '../toolbar-support.js';

// This suite uses the published package, not a synthetic native bundle or a
// mock DOM. Point DSH_MODEL_UI_CLIENT at a release's lib/client.js to test it.
function modelsManifestPath() {
  const override = process.env.DSH_MODEL_UI_CLIENT;
  if (override) return resolve(dirname(override), '../package.json');
  const install = process.env.DSH_INSTALL_DIR;
  if (install) return createRequire(resolve(install, 'package.json')).resolve(`${NATIVE_PACKAGE}/package.json`);
  const require = createRequire(import.meta.url);
  try { return require.resolve(`${NATIVE_PACKAGE}/package.json`); }
  catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
  // npm normally installs both the CLI symlink and Node in the same prefix.
  const global = resolve(dirname(process.execPath), '../lib/node_modules/@deepseek-ai/dsh/package.json');
  if (existsSync(global)) return createRequire(global).resolve(`${NATIVE_PACKAGE}/package.json`);
  throw new Error('Native Models is not installed here; set DSH_INSTALL_DIR or DSH_MODEL_UI_CLIENT to run the release contract.');
}

const manifestPath = modelsManifestPath();
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
assert.equal(manifest.name, NATIVE_PACKAGE);
const version = manifest.version;
assert.equal(typeof version, 'string');
const entry = manifest.exports?.['./client'];
const nativePath = resolve(dirname(manifestPath), typeof entry === 'string' ? entry : entry.default);
if (process.env.DSH_MODEL_UI_CLIENT) {
  assert.equal(realpathSync(process.env.DSH_MODEL_UI_CLIENT), realpathSync(nativePath), 'override must be the package-declared entry');
}
const native = readFileSync(nativePath, 'utf8');
const formatted = version === '0.2.2-rc.1';

function checkedSource() {
  const patched = buildNativeToolbar(native, version);
  assert.notEqual(patched, null, `Unsupported published Native Models ${version} (${sha256(native)}) at ${nativePath}`);
  return patched;
}

function capture(text, pattern) {
  const match = text.match(pattern);
  assert.ok(match?.[1], `No contract match for ${pattern}`);
  return match[1];
}

// Carrier specimen uses the independently observed wire framing: native
// bundle executable + `;\n` for each module, followed by the combo map.
// Do not produce the input by calling the transform's own executable helper.
const nativeExecutable = native.replace(/(?:\r?\n)?\/\/# sourceMappingURL=client\.js\.map\r?\n?$/, '').replace(/\n?$/, '\n');
const beforeModule = '/* another module before Models */\n;\n';
const afterModule = '/* another module after Models */\n;\n';
const map = '//# sourceMappingURL=/plugins/actual-combo.js.map\n';

function carrier(form) {
  const segment = nativeExecutable + ';\n';
  return form === 'single' ? segment + map : beforeModule + segment + afterModule + map;
}

function expectedCarrier(form, patched) {
  const segment = executable(patched) + ';\n';
  return form === 'single' ? segment : beforeModule + segment + afterModule;
}

test(`native patch checks the published ${version} manifest AND exact bytes`, () => {
  assert.equal(sha256(native), SUPPORTED_BUILDS.get(version));
  assert.equal(isSupportedBuild(version, native), true);
  assert.equal(buildNativeToolbar('/* no native artifact */', version), null);
  assert.equal(buildNativeToolbar(native, '0.2.2-rc.999'), null, 'identical bytes under an unknown version must fail closed');
  assert.equal(buildNativeToolbar(native, formatted ? '0.2.2-rc.5' : '0.2.2-rc.1'), null, 'known version with the other release shape must fail closed');
  assert.equal(buildNativeToolbar(native + '\n', version), null);
  const patched = checkedSource();
  assert.equal(buildNativeToolbar(patched, version), null, 'already-patched source must not match again');
  new Script(patched);
});

test('the original pi-ai Fetch button survives with the batch slot as its immediate sibling', () => {
  const patched = checkedSource();
  const fetchLabel = formatted ? 'children: busy ? t("fetching") : t("fetchModels")' : 'children:busy?t(`fetching`):t(`fetchModels`)';
  const originalButton = native.slice(native.lastIndexOf(formatted ? '(0, react_jsx_runtime.jsx)("button", {' : '(0,react_jsx_runtime.jsx)(`button`,{', native.indexOf(fetchLabel)), native.indexOf(fetchLabel) + fetchLabel.length);
  assert.ok(originalButton.startsWith('(0,'));
  assert.match(originalButton, /disabled:\s*disabled\s*\|\|\s*busy\s*\|\|\s*!askable\s*\|\|\s*props\.probeBlocked/);
  assert.match(originalButton, /onClick:.*(?:\n\s*)?fetchModels\(\)/);
  assert.ok(patched.includes(originalButton), 'original handler and disabled conditions are byte-for-byte preserved');
  const afterFetch = patched.slice(patched.indexOf(fetchLabel) + fetchLabel.length, patched.indexOf(fetchLabel) + fetchLabel.length + 640);
  assert.match(afterFetch, /^\s*\}\),\s*props\.renderCatalogActions\?\.\(\{ disabled: disabled \|\| busy \|\| candidates !== void 0 \}\) \?\? null\s*\]\s*\}\),\s*models\.length/);
  assert.ok(patched.includes(JSON.stringify(TOOLBAR_SLOT) + ': { kind: "list", scope: "root" }'), 'flow-content dialog belongs under the default layout-neutral anchor');
  assert.equal((patched.match(/renderCatalogActions: share => renderSlot/g) || []).length, 2, 'only both existing-provider edit paths receive the extension');
  const originalSeats = /renderSlot\(["`]settings\.models\.(?:provider-card|footer)["`]/g;
  assert.deepEqual(patched.match(originalSeats), native.match(originalSeats), 'preserves native public slots');
  assert.equal((patched.match(/props\.renderCatalogActions\?\./g) || []).length, 1, 'no secondary surface or footer fallback');
});

test('the seat admits only persisted pi-ai profiles and shares no private draft or probe', () => {
  const patched = checkedSource();
  // Execute the actual pure predicates and share callback from the output,
  // without loading the browser factory or inventing React/DOM behavior.
  const admit = new Function('props', 'namespace', 'return ' + capture(patched, /const dmbHasToolbar = ([^;]+);/));
  const props = { configured: true, renderCatalogActions() {} };
  const namespace = { ns: 'llm-pi-ai' };
  assert.equal(admit(props, namespace), true);
  assert.equal(admit({ ...props, configured: false }, namespace), false);
  assert.equal(admit({ ...props, renderCatalogActions: undefined }, namespace), false);
  assert.equal(admit(props, { ns: 'llm-deepseek' }), false);
  assert.match(patched, /function renderProviderEditor\([\s\S]{0,200}configured: row\.configured|function renderProviderEditor\([\s\S]{0,200}configured:row\.configured/);

  const share = capture(patched, /renderCatalogActions: (!dmbHasToolbar[^\n]+\{\n[\s\S]*?\n  \}\)),/);
  const received = new Function('dmbHasToolbar', 'props', 'namespace', 'disabled', 'dmbLocallyDirty', 'expectedRevision', 'setDmbRevision', 'return ' + share);
  const identity = { provider: 'demo', displayName: 'Demo', apiKey: 'not-a-real-secret', renderCatalogActions: value => value };
  let pending = null;
  const slot = received(true, identity, { ...namespace, revision: 6, user: { never: 'shared' } }, false, false, 5, update => { pending = update(pending); });
  const data = slot({ disabled: true });
  assert.deepEqual(Object.keys(data).sort(), ['configured', 'dirty', 'disabled', 'displayName', 'onSaved', 'providerId', 'settingsNs']);
  assert.deepEqual({ ...data, onSaved: typeof data.onSaved }, { configured: true, dirty: true, disabled: true, displayName: 'Demo', onSaved: 'function', providerId: 'demo', settingsNs: 'llm-pi-ai' });
  data.onSaved(5);
  data.onSaved('7');
  assert.equal(pending, null, 'non-integer or already-current revision cannot trigger a refresh');
  data.onSaved(7);
  data.onSaved(6);
  assert.equal(pending, 7, 'a later stale callback cannot roll back a pending revision');
  assert.equal(received(false, identity, namespace, false, false, 1, () => {}), undefined);
});

test('clean/reverted draft is allowed, real edits and staged credential removal block opening', () => {
  const patched = checkedSource();
  const predicate = capture(patched, /const dmbLocallyDirty = ([\s\S]*?);\n/);
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const pathOpsCode = formatted
    ? capture(native, /(function pathOps\(base, before, after\) \{[\s\S]*?\n\t\t\})/)
    : capture(native, /(function pathOps\(base,before,after\)\{[^\n]*?return ops\})/);
  const nativePathOps = new Function('isRecord', `${pathOpsCode}; return pathOps;`)(isRecord);
  const dirty = new Function('dmbHasToolbar', 'keyDraft', 'draft', 'dmbDraftBaseline', 'settingsPath', 'pathOps', `return ${predicate};`);
  const baseline = { retryPolicy: { mode: 'merge' }, models: [{ id: 'x', contextWindow: 128000 }] };
  function dirtyWith(key, value, enabled = true) {
    return dirty(enabled, key, value, baseline, ['providers', 'demo'], nativePathOps);
  }
  assert.equal(dirtyWith(undefined, baseline), false, 'rc.5 initial key draft never throws');
  assert.equal(dirtyWith('', structuredClone(baseline)), false, 'rc.1 blank key and reverted draft are clean');
  assert.equal(dirtyWith('a-temporary-value', baseline), true);
  assert.equal(dirtyWith({ ref: 'DEMO_API_KEY' }, baseline), true);
  assert.equal(dirtyWith({ ref: 'DEMO_API_KEY', removed: true }, baseline), true);
  assert.equal(dirtyWith(undefined, { ...baseline, models: [{ id: 'x', contextWindow: 256000 }] }), true);
  assert.equal(dirtyWith(undefined, { ...baseline, retryPolicy: {} }), true);
  assert.equal(dirtyWith(undefined, baseline, false), false);
  assert.match(patched, /const \[dmbDraftBaseline, setDmbDraftBaseline\] = \(0, react\.useState\)\(\(\) => draft\)/, 'normalize with the native editor, not the raw persisted document');
});

test('batch revision reloads only a clean native draft and clears capacity spelling without replacing row identity', () => {
  const patched = checkedSource();
  const body = capture(patched, /\(0, react\.useEffect\)\(\(\) => \{\n(  if \(dmbRevision[\s\S]+?)\n\}, \[dmbRevision,/);
  const synchronize = new Function('dmbRevision', 'namespace', 'busy', 'listBusy', 'dmbLocallyDirty', 'expectedRevision', 'dmbReadDraft', 'setDraft', 'setDmbDraftBaseline', 'schema', 'settingsPath', 'setCommittedOriginal', 'setExpectedRevision', 'setDmbRowsRevision', 'setDmbRevision', body);
  const persisted = { models: [{ id: 'x', contextWindow: 256000 }] };
  const normalized = { ...persisted, retryPolicy: { mode: 'merge' } };
  function refresh({ seen = 8, revision = 8, expected = 7, busy = false, listBusy = false, dirty = false } = {}) {
    const changes = [];
    const record = name => value => changes.push([name, value]);
    synchronize(revision, { revision: seen, user: persisted }, busy, listBusy, dirty, expected, () => normalized, record('draft'), record('baseline'), { getPath: value => value }, ['providers', 'demo'], record('committed'), record('expected'), record('rows'), record('pending'));
    return changes;
  }
  assert.deepEqual(refresh({ seen: 7 }), [], 'wait for the confirmed namespace read');
  assert.deepEqual(refresh({ busy: true }), []);
  assert.deepEqual(refresh({ listBusy: true }), []);
  assert.deepEqual(refresh({ dirty: true }), [['pending', null]], 'never discard local changes');
  assert.deepEqual(refresh({ expected: 8 }), [['pending', null]], 'never replace a newer native save');
  assert.deepEqual(refresh({ seen: 9 }), [['draft', normalized], ['baseline', normalized], ['committed', persisted], ['expected', 9], ['rows', 9], ['pending', null]]);

  const clear = new Function('dmbSeenRowsRevision', 'dmbRowsRevision', 'entries', 'setDmbSeenRowsRevision', capture(patched, /(const dmbClearCapacityText = [\s\S]+?)\nconst rows\s*=/));
  const editing = new Map([['contextWindow', '128K']]);
  const rows = [{ state: { key: 1, expanded: true, editing } }, { state: { key: 2, expanded: false, editing: new Map() } }];
  const untouched = rows[1].state;
  clear(7, 7, rows, () => assert.fail('same revision should not clear typed text'));
  assert.equal(rows[0].state.editing, editing);
  clear(7, 8, rows, revision => assert.equal(revision, 8));
  assert.deepEqual(rows[0].state, { key: 1, expanded: true, editing: new Map() });
  assert.equal(rows[1].state, untouched);
  assert.equal(editing.get('contextWindow'), '128K', 'does not mutate the previous row snapshot');
  assert.ok(/useModelRows\(models,\s*onChange,\s*disabled,\s*props\.dmbRowsRevision\)/.test(patched), 'pi-ai row hook receives the refreshed revision');
  assert.ok(!/(?:key|id)\s*:\s*dmbRowsRevision|\},\s*dmbRowsRevision\)/.test(patched), 'sync revision must not remount the toolbar or its dialog');
});

test('carrier accepts exactly one complete native executable and preserves adjacent modules', () => {
  assert.equal(executable(native), nativeExecutable);
  const patched = checkedSource();
  for (const form of ['single', 'batch']) {
    const output = transformNativeCombo(carrier(form), native, patched);
    assert.equal(sha256(output), sha256(expectedCarrier(form, patched)), `complete ${form} carrier bytes`);
    assert.doesNotMatch(output, /\/\/# sourceMappingURL=/);
    new Script(output);
  }
  assert.throws(() => transformNativeCombo('/* wrong artifact */', native, patched), /carrier executable segment: expected 1, got 0/);
  assert.throws(() => transformNativeCombo(nativeExecutable + '\n', native, patched), /carrier executable segment: expected 1, got 0/);
  assert.throws(() => transformNativeCombo(carrier('single') + carrier('single'), native, patched), /carrier executable segment: expected 1, got 2/);
});

async function hostFixture(t, { broken = [], release = version, withNative = true } = {}) {
  const nativeUrl = `plugins/??${NATIVE_PACKAGE}/client.js&rev=aaa`;
  const batchUrl = `plugins/??dep/client.js,${NATIVE_PACKAGE}/client.js&rev=bbb`;
  const graph = { release: { version: release }, entries: [{ id: NATIVE_PACKAGE, rev: 'r1', url: nativeUrl }],
    batches: [{ entries: ['dep', NATIVE_PACKAGE], url: batchUrl }] };
  const responses = new Map([
    [nativeUrl, broken.includes('single') ? '/* wrong native single */' : carrier('single')],
    [batchUrl, broken.includes('batch') ? '/* wrong startup combo */' : carrier('batch')],
  ]);
  const effects = [], reads = [];
  let route, tap, changed, health;
  const ctx = {
    clientModules: {
      clientPath(id) { assert.equal(id, NATIVE_PACKAGE); return withNative ? nativePath : undefined; },
      graph() { return graph; },
      onGraphChanged(fn) { changed = fn; return () => { changed = null; }; },
      async fetchBundle(request) {
        assert.equal(request.method, 'GET');
        const url = new URL(request.url);
        const path = url.pathname.slice(1) + url.search;
        reads.push(path);
        assert.ok(responses.has(path), `unexpected Host carrier read: ${path}`);
        return new Response(responses.get(path));
      },
    },
    webServer: {
      register(value) { route = value; return () => { route = null; }; },
      tapIndex(fn) { tap = fn; return () => { tap = null; }; },
    },
    on(event, read) { assert.equal(event, 'model-batch/toolbar-health'); health = read; effects.push(() => { health = null; }); },
    logger: { warn() {} },
    effect(factory) { const disposer = factory(); effects.push(disposer); return disposer; },
  };
  await installBridge(ctx);
  const dispose = async () => { while (effects.length) await effects.pop()(); };
  t.after(dispose);
  return { graph, nativeUrl, batchUrl, get route() { return route; }, get tap() { return tap; },
    reads, responses, health: () => health?.(), changed: () => changed?.(), dispose,
    request: (path, method = 'GET') => route.resource(new Request(new URL(path, 'http://dsh.invalid/'), { method })) };
}

const statusUrl = '/dmb-native-models/status.json';

test('Host preflights both advertised artifacts, rewrites only their URLs and serves cached exact outputs', async t => {
  const host = await hostFixture(t);
  assert.equal(host.route.path, '/dmb-native-models', 'Host prefix patterns exclude the trailing slash');
  assert.deepEqual(host.reads, [host.nativeUrl, host.batchUrl]);
  const current = await (await host.request(statusUrl)).json();
  assert.equal(current.compatible, true);
  assert.equal(current.degraded, false);
  assert.equal(current.nativeVersion, version);
  assert.equal(current.nativeSha256, sha256(native));
  assert.equal(current.transformed, 2);
  assert.equal(current.artifacts.length, 2);
  assert.notEqual(...current.artifacts);
  for (const url of current.artifacts) assert.match(url, /^dmb-native-models\/[0-9a-f]+\.js$/);
  const input = `<script src="${host.batchUrl.replaceAll('&', '&amp;')}"></script><script>const x={"url":"${host.nativeUrl}"}</script><script src="plugins/??unrelated.js&rev=c"></script>`;
  const output = host.tap(input);
  assert.equal(output, input.replace(host.batchUrl.replaceAll('&', '&amp;'), current.artifacts[1]).replace(host.nativeUrl, current.artifacts[0]));
  for (const [index, form] of ['single', 'batch'].entries()) {
    const response = await host.request(current.artifacts[index]);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.text();
    assert.equal(sha256(body), sha256(expectedCarrier(form, checkedSource())), `complete Host ${form} carrier bytes`);
    new Script(body);
  }
  assert.deepEqual(host.reads, [host.nativeUrl, host.batchUrl], 'GET uses verified cached bytes');
  assert.equal(sha256(readFileSync(nativePath)), sha256(native), 'native installed file must never be modified');
});

test('Host mismatch is status-only: no index/toolbar injection for either bad startup artifact or unknown release', async t => {
  for (const options of [{ broken: ['single'] }, { broken: ['batch'] }, { release: '0.2.2-rc.999' }, { withNative: false }]) {
    const host = await hostFixture(t, options);
    assert.equal(host.tap, undefined);
    const response = await host.request(statusUrl);
    assert.equal(response.status, 200);
    const status = await response.json();
    assert.equal(status.compatible, false);
    assert.equal(status.degraded, true);
    assert.equal(status.transformed, 0);
    assert.ok(status.lastError);
    assert.equal(host.health().lastError, status.lastError);
    assert.equal(host.health().compatible, false);
    assert.equal((await host.request('/dmb-native-models/not-advertised.js')).status, 404);
    await host.dispose();
  }
});

test('Host leaves ordinary routes alone, does not read for HEAD, and invalidates a changed native revision', async t => {
  const host = await hostFixture(t);
  const { artifacts: [primary] } = await (await host.request(statusUrl)).json();
  assert.equal((await host.request('/dmb-native-models/unknown.js')).status, 404);
  assert.equal((await host.request(primary, 'POST')).status, 405);
  assert.equal(await (await host.request(primary, 'HEAD')).text(), '');
  assert.deepEqual(host.reads, [host.nativeUrl, host.batchUrl], 'HEAD does not perform a native read');
  host.graph.entries[0].rev = 'a-new-unverified-build';
  host.changed();
  assert.equal(host.tap(host.nativeUrl), host.nativeUrl);
  assert.equal((await host.request(primary)).status, 404);
  assert.equal((await (await host.request(statusUrl)).json()).compatible, false);
  await host.dispose();
  assert.equal(host.health(), undefined);
  assert.equal(host.route, null);
  assert.equal(host.tap, null);
});

test('a later graph batch is lazy and a carrier mismatch yields only its original advertised URL', async t => {
  const host = await hostFixture(t);
  const late = host.batchUrl.replace('bbb', 'next');
  host.graph.batches[0].url = late;
  host.responses.set(late, '/* changed carrier no longer contains the pinned segment */');
  host.changed();
  const url = host.tap(late);
  assert.notEqual(url, late);
  assert.equal(await (await host.request(url, 'HEAD')).text(), '');
  assert.deepEqual(host.reads, [host.nativeUrl, host.batchUrl]);
  const get = await host.request(url);
  assert.equal(get.status, 307);
  assert.equal(get.headers.get('location'), '../' + late);
  assert.equal(get.headers.get('cache-control'), 'no-store');
  assert.deepEqual(host.reads, [host.nativeUrl, host.batchUrl, late]);
  assert.equal((await (await host.request(statusUrl)).json()).degraded, true);
});

test('provider popup stays bound to the seat and sends the saved revision without using it as a key', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(client, /const provider = props.providerId/);
  assert.match(client, /opened && h\(ModelBatchEditor, \{ key: props.providerId,\s+providerId: props.providerId, displayName: props.displayName, onSaved: props.onSaved/);
  assert.match(client, /props.onSaved\(value.revision\)/);
  assert.doesNotMatch(client, /function changeProvider|loadProviders\(|providersLoaded|providerLimit|settings.models.footer/);
});
