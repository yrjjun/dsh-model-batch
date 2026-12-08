import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const css = source.match(/const css = `([\s\S]*?)`;/)[1];

// Static integration checks, not a mock browser or a substitute for visual verification.
test('batch UI targets the native model toolbar without replacing provider cards or the page', () => {
  assert.equal((source.match(/ctx\.slots\.inject\('model-batch\.catalog-actions'/g) || []).length, 1);
  assert.match(source, /name: 'model-batch\.catalog-actions', id: 'model-batch-provider-popup', order: 10/);
  assert.doesNotMatch(source, /settings\.models\.footer|settings\.models\.provider-card|name: 'root'/);
  assert.doesNotMatch(source, /ctx\.slots\.(?:inject|register)\([^\n]*settings\.section/);
  assert.match(source, /ctx\.effect\(\(\) => ctx\.slots\.inject/);
});

test('official Models page is the activation dependency and adds no runtime packages', () => {
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings-models'));
  for (const key of ['dependencies', 'peerDependencies', 'devDependencies']) assert.equal(manifest[key], undefined);
  assert.equal(manifest.engines.dsh, undefined);
  assert.equal(manifest.dsh.engines.dsh, '>=0.2.2-rc.1 <0.3.0');
  assert.deepEqual([...source.matchAll(/require\('([^']+)'\)/g)].map(match => match[1]), ['react']);
});

// REGRESSION: the host resolves a client half by the Loader row name (the profile
// dependency key) against the nearest package.json `name`. A mismatch silently
// drops the whole browser half — no toolbar slot content, no popup — while the
// agent tool keeps working, so nothing else fails loudly.
test('client bundle registers under the manifest package name', () => {
  const id = source.match(/window\.__ModuleLoader__\.load\(\{\s*id: '([^']+)'/)[1];
  assert.equal(id, manifest.name);
  assert.equal(manifest.exports['./client'], './client.js');
});

test('popup starts closed and mounts the editor only after a deliberate button click', () => {
  const integration = source.slice(source.indexOf('function ModelsBatchSection'));
  assert.match(integration, /\[opened, setOpened\] = React\.useState\(false\)/);
  assert.match(integration, /h\('button'/);
  assert.match(integration, /'aria-haspopup': 'dialog'/);
  assert.match(integration, /onClick: \(\) => \{ if \(!cannotOpen\) \{ setPopupError\(''\); setOpened\(true\); \} \}/);
  assert.match(integration, /const cannotOpen = !allowed \|\| props.disabled \|\| props.dirty/);
  assert.match(integration, /'aria-disabled': Boolean\(cannotOpen\)/);
  assert.match(integration, /'aria-describedby': popupId \+ '-reason'/);
  assert.match(integration, /id: popupId \+ '-reason', className: 'dmb-sr' \}, entryHint/);
  assert.match(css, /\.dmb-toolbar-button\{min-height:28px;/);
  assert.match(integration, /opened && h\(ModelBatchEditor/);
  assert.doesNotMatch(integration, /dmb-disclosure|action: 'apply'/);
});

test('native modal traps focus, handles Escape, releases its top layer and restores the trigger', () => {
  const integration = source.slice(source.indexOf('function ModelsBatchSection'));
  assert.match(integration, /h\('dialog'/);
  assert.match(integration, /'aria-modal': true, 'aria-labelledby': popupId \+ '-title'/);
  assert.match(integration, /node\.showModal\(\)/);
  assert.match(integration, /return \(\) => \{ if \(node\.open\) node\.close\(\); \}/);
  assert.match(integration, /onCancel: event => \{ event\.preventDefault\(\); event\.stopPropagation\(\); closePopup\(\); \}/);
  assert.match(integration, /event\.key === 'Escape'/);
  assert.match(integration, /trigger\.current\.focus\(\)/);
});

test('popup cannot close during a submitted save and shares synchronous activity with the editor', () => {
  assert.match(source, /function setActivity\(action\)/);
  assert.match(source, /props\.onBusyChange\(action\)/);
  assert.match(source, /setActivity\(request\.action\)/);
  assert.match(source, /if \(pending\.current === 'apply'\) return/);
  assert.match(source, /disabled: saving/);
  assert.match(source, /onBusyChange: reportActivity/);
});

test('embedded editor leaves vertical scrolling and horizontal insets to the native page', () => {
  const root = css.match(/\.dmb-root\{([^}]+)\}/)[1];
  assert.doesNotMatch(root, /height:100%|overflow-y|position:fixed/);
  assert.ok((css.match(/\.dmb-container\{margin:0;padding:8px 0 20px\}/g) || []).length === 1);
  assert.match(css, /@media\(max-width:600px\)\{\.dmb-container\{padding:8px 0 20px\}/);
});

test('batch writes still use the one authenticated endpoint and manual save handler', () => {
  assert.equal((source.match(/ctx\.connection\.rpc\.call\(/g) || []).length, 1);
  assert.match(source, /rpc\.call\('\/model-batch', 'config', request, abort\.signal\)/);
  assert.equal((source.match(/rpc\(\{ action: 'apply'/g) || []).length, 1);
  assert.match(source, /async function savePreview\(\)/);
  assert.match(source, /preview\.generation !== generation\.current/);
  assert.doesNotMatch(source, /fetch\(|document\.body|iframe|localStorage|sessionStorage/);
});

test('integrated entry has Chinese and English display metadata', () => {
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8')).meta;
    assert.ok(meta.title && meta.description);
  }
  assert.match(source, /integratedHint: 'Open a window/);
  assert.match(source, /integratedHint: '点击按钮/);
});

// The built-in model editor defaults a level's request value to the level name
// (`level === 'off' ? null : level`), and the pi-ai catalog maps 2685 of 2706
// levels the same way. Prefilling it keeps the batch popup from demanding a
// hand-typed vendor value for every checked level.
test('context shorthand discloses the exact binary multiplier in both languages', () => {
  for (const match of source.matchAll(/contextHint: '([^']+)'/g)) assert.match(match[1], /128K = 131072.*1M = 1048576/s);
  assert.match(source, /'aria-describedby': uid \+ '-context-hint'/);
});

test('restrict a multi-model draft to shared protocol levels without silently changing selections', () => {
  assert.match(source, /models\.some\(model => selected\.has\(model\.id\) && \(!model\.api \|\| model\.api === 'google-generative-ai'\)\)/);
  assert.match(source, /if \(fixedLevels && \(!FIXED_LEVELS\.includes\(id\) \|\| wire !== id\)\) return \{ issue: 'fixedLevels' \}/);
  assert.match(source, /disabled: fixedLevels && !FIXED_LEVELS\.includes\(id\) && !draft\.efforts\[id\]\.checked/);
  assert.match(source, /draft\.reasoning === 'replace' && Object\.keys\(efforts\)\.every\(id => id === 'off'\)/);
});

test('effort request values are prefilled with the built-in default, not left blank', () => {
  assert.match(source, /function defaultWire\(id\) \{\s*return id === 'off' \? '' : id;/);
  assert.match(source, /wire: defaultWire\(id\)/);
  assert.match(source, /if \(change\.checked === true && !next\.wire\.trim\(\) && id !== 'off'\) next\.wire = defaultWire\(id\)/);
  assert.doesNotMatch(source, /wire: '' \}\)/);
});
