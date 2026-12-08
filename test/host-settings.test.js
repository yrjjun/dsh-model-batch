// Fresh, private fixture: run the installed Loader, SettingsForms, ConfigEditor,
// LlmRuntime and pi-ai adapter together. No live profile, HTTP listener or inference.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ModelBatchService } from '../service.js';

const install = process.env.DSH_INSTALL_DIR;
for (const expressions of [false, true]) test(expressions
  ? 'installed Host: generated model targets never produce partial or wrong-row saves'
  : 'installed Host: selected fields and sparse catalog overrides persist on a disposable profile', {
  skip: !install && 'set DSH_INSTALL_DIR to run the installed Host persistence test', timeout: 15000,
}, async t => {
  const anchor = join(install, 'package.json');
  const host = createRequire(anchor);
  const { boot, readProfilePatches } = host('@deepseek-ai/dsh-app-boot');
  const tempRoot = await realpath(tmpdir());
  const home = await mkdtemp(join(tempRoot, 'dmb-host-settings-'));
  const dir = join(home, 'profile');
  const patchPath = join(dir, 'cordis.patch.yml');
  const conf = join(home, 'empty.yml');
  let ctx, svc;
  t.after(async () => {
    try { await svc?.dispose(); await ctx?.fiber.dispose(); }
    finally {
      // Only remove the fresh direct child of the canonical temp root created above.
      assert.equal(await realpath(home), home);
      assert.ok(dirname(home) === tempRoot && /^dmb-host-settings-[A-Za-z0-9]+$/.test(basename(home)));
      await rm(home, { recursive: true, force: true });
    }
  });
  await mkdir(dir);
  const provider = 'fixture-batch-offline', ns = 'llm-pi-ai';
  const original = { providers: {
    [provider]: { api: 'openai-completions', baseURL: 'https://offline.invalid/v1',
      headers: { 'X-Fixture': 'preserve-me' }, models: [
        { id: 'org/first.v1', contextWindow: 8192, input: ['text'], reasoningEfforts: { low: 'low', high: 'high' } },
        { id: 'untouched', contextWindow: expressions ? { __jsExpr: '4096' } : 4096, reasoningEfforts: false },
        ...(expressions ? [{ id: { __jsExpr: "'computed-id'" }, contextWindow: 32768 }] : []),
      ] },
    openai: { apiKeyEnv: 'DMB_FIXTURE_HAS_NO_CREDENTIAL' },
  } };
  const rows = [{ insert: [
    { id: 'llm', name: '@deepseek-ai/dsh-llm' },
    { id: 'config-editor', name: '@deepseek-ai/dsh-config-editor' },
    { id: 'settings', name: '@deepseek-ai/dsh-settings' },
    { id: ns, name: '@deepseek-ai/dsh-llm-pi-ai', config: original },
  ] }];
  await writeFile(conf, '[]\n');
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'dmb-fixture', private: true }));
  await writeFile(patchPath, JSON.stringify(rows)); // JSON is valid YAML
  const profile = { name: 'dmb-fixture', home, dir, cwd: dir, patchPath, installAnchor: anchor,
    startedBundles: [], overlays: [], telemetryDisabledEnv: '1' };
  ctx = await boot('dmb-fixture', conf, readProfilePatches('dmb-fixture', profile), root => {
    root.provide('profileContext', profile);
    root.provide('credentials', { resolve: async () => undefined });
  }, pathToFileURL(anchor).href);
  assert.ok(ctx.get('settings') && ctx.get('configEditor') && ctx.get('llm'));
  const raw = () => ctx.configEditor.entries().find(e => e.options.id === ns).options.config;
  svc = new ModelBatchService(ctx);
  const call = request => svc.dispatch(request, { actor: 'owner:disposable-test' });
  const list = await call({ action: 'list', provider });
  const first = list.models.find(m => m.id === 'org/first.v1');
  assert.equal(first.api, 'openai-completions');
  const before = await readFile(patchPath, 'utf8');
  if (expressions) {
    for (const id of ['untouched', 'computed-id']) {
      await assert.rejects(call({ action: 'preview', provider, revision: list.revision,
        models: [first.id, id], patch: { contextWindow: 65536 } }), e => /model-batch\/(invalid-model|unsupported)/.test(e.code));
      assert.equal(await readFile(patchPath, 'utf8'), before, 'mixed literal/computed batch is fully rejected');
    }
    // rc.5's ConfigEditor also schema-validates unselected raw fields before
    // interpolation. Never replace a sibling expression just to make it persist.
    await assert.rejects(async () => {
      const p = await call({ action: 'preview', provider, revision: list.revision, models: [first.id], patch: { contextWindow: 32768 } });
      await call({ action: 'apply', planId: p.planId });
    }, e => e.code === 'model-batch/host-rejected' && /表达式/.test(e.message));
    assert.deepEqual(raw(), original);
    assert.equal(await readFile(patchPath, 'utf8'), before);
    return;
  }
  const stale = await call({ action: 'preview', provider, revision: list.revision, models: [first.id], patch: { contextWindow: 32768 } });
  const preview = await call({ action: 'preview', provider, revision: list.revision, models: [first.id],
    patch: { contextWindow: '128K', input: ['text', 'image'], reasoning: { mode: 'replace', efforts: { medium: 'medium' } } } });
  assert.equal(preview.changed, 1);
  assert.equal(before, await readFile(patchPath, 'utf8'), 'preview does not write');
  const result = await call({ action: 'apply', planId: preview.planId });
  assert.equal(result.status, 'saved'); assert.ok(result.revision > list.revision);
  const expected = structuredClone(original);
  Object.assign(expected.providers[provider].models[0], { contextWindow: 131072, input: ['text', 'image'], reasoningEfforts: { medium: 'medium' } });
  assert.deepEqual(raw(), expected);
  // Use the native YAML reader, including its !!js tag, against the test file.
  const readSaved = () => readProfilePatches('dmb-fixture', profile).findLast(row => row.id === ns).config;
  await assert.rejects(call({ action: 'apply', planId: stale.planId }), { code: 'model-batch/conflict' });
  assert.deepEqual(readSaved(), expected);
  assert.deepEqual(await call({ action: 'apply', planId: preview.planId }), result);
  const localCatalog = await call({ action: 'list', provider: 'openai' });
  assert.ok(localCatalog.models.length > 1, 'no key is needed to discover the installed catalog');
  const target = localCatalog.models[0];
  assert.ok(target.api, 'the effective catalog protocol is available without credentials');
  const sparse = await call({ action: 'preview', provider: 'openai', revision: localCatalog.revision,
    models: [target.id], patch: { input: ['text'] } });
  assert.equal((await call({ action: 'apply', planId: sparse.planId })).status, 'saved');
  expected.providers.openai.modelOverrides = { [target.id]: { input: ['text'] } };
  assert.deepEqual(raw(), expected);
  assert.deepEqual(readSaved(), expected);
});
