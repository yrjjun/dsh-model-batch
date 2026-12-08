// Use installed Cordis/Loader/ConfigEditor plus the real HMR queue; no watcher,
// browser, sockets, live profile or installation changes. Only the synthetic
// route is written while setting up the isolated profile.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL, fileURLToPath } from 'node:url';

const install = process.env.DSH_INSTALL_DIR;

function deferred() {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
}

async function withDeadline(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('plugin teardown was blocked behind its own queued edit')), ms);
    })]);
  } finally { clearTimeout(timer); }
}

test('installed ConfigEditor + HMR: plugin disable ahead of a queued edit finishes without a write', {
  skip: !install && 'set DSH_INSTALL_DIR to run the installed Host lifecycle test', timeout: 15000,
}, async t => {
  const anchor = join(install, 'package.json');
  const host = createRequire(anchor);
  const { boot, readProfilePatches } = host('@deepseek-ai/dsh-app-boot');
  const { default: Hmr } = host('@deepseek-ai/dsh-hmr');
  // Only exercise the authentic queue. Don't instantiate the HMR watcher,
  // which uses launch-time loader hooks and watches the installation.
  const hmr = Object.assign(Object.create(Hmr.prototype), {
    operations: Promise.resolve(), executing: new AsyncLocalStorage(), closing: false,
  });
  const tempRoot = await realpath(tmpdir());
  const home = await mkdtemp(join(tempRoot, 'dmb-host-lifecycle-'));
  const dir = join(home, 'profile');
  const patchPath = join(dir, 'cordis.patch.yml');
  const conf = join(home, 'empty.yml');
  const entryId = 'model-batch-fixture';
  const modelId = 'fixture/literal.v1';
  const provider = 'fixture-batch-offline';
  const route = { baseURL: 'https://offline.invalid/v1', api: 'openai-completions', models: [{ id: modelId, contextWindow: 8192 }] };
  const data = [{ insert: [
    { id: 'llm', name: '@deepseek-ai/dsh-llm' },
    { id: 'config-editor', name: '@deepseek-ai/dsh-config-editor' },
    { id: 'settings', name: '@deepseek-ai/dsh-settings' },
    { id: 'llm-pi-ai', name: '@deepseek-ai/dsh-llm-pi-ai', config: { providers: { [provider]: route } } },
    { id: entryId, name: fileURLToPath(new URL('../index.js', import.meta.url)) },
  ] }];
  const before = `${JSON.stringify(data)}\n`;
  let ctx, definition, toolActive = false, rpcActive = false;
  t.after(async () => {
    try { await ctx?.fiber.dispose(); }
    finally {
      // Only remove the direct child of canonical tempRoot created above.
      assert.equal(await realpath(home), home);
      assert.ok(dirname(home) === tempRoot && /^dmb-host-lifecycle-[A-Za-z0-9]+$/.test(basename(home)));
      await rm(home, { recursive: true, force: true });
    }
  });
  await mkdir(dir);
  await writeFile(conf, '[]\n');
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'dmb-fixture', private: true }));
  await writeFile(patchPath, before);
  const profile = { name: 'dmb-fixture', home, dir, cwd: dir, patchPath, installAnchor: anchor,
    startedBundles: [], overlays: [], telemetryDisabledEnv: '1' };
  ctx = await boot('dmb-fixture', conf, readProfilePatches('dmb-fixture', profile), root => {
    root.provide('profileContext', profile);
    root.provide('credentials', { resolve: async () => undefined });
    root.provide('hmr', hmr);
    root.provide('webServer', {});
    root.provide('connection', { rpc: { handle() { rpcActive = true; return () => { rpcActive = false; }; } } });
    root.provide('tools', { register(tool) { definition = tool; toolActive = true; return () => { toolActive = false; }; } });
    root.provide('sandboxPolicy', { resolve() { return { mode: 'danger-full-access' }; } });
  }, pathToFileURL(anchor).href);
  assert.ok(toolActive && rpcActive);
  const adapter = () => ctx.configEditor.entries().find(entry => entry.options.id === 'llm-pi-ai');
  const exec = { agent: { id: 'fixture-agent', session: { id: 'fixture-session' } }, signal: new AbortController().signal };
  const listed = await definition.execute({ action: 'list', provider }, exec);
  const preview = await definition.execute({ action: 'preview', provider, revision: listed.revision, models: [modelId], patch: { contextWindow: 16384 } }, exec);
  assert.equal(preview.changed, 1);

  // This is the same queue a real reload/disable owns; stop the plugin
  // through its actual Loader entry with ConfigEditor queued behind it.
  const doDisable = deferred();
  const disabled = hmr.runExclusive(async () => {
    await doDisable.promise;
    await ctx.configEditor.entries().find(entry => entry.options.id === entryId).update({ disabled: true });
  });
  const pending = definition.execute({ action: 'apply', planId: preview.planId }, exec);
  const expected = assert.rejects(pending, { code: 'model-batch/cancelled' });
  doDisable.resolve();
  await withDeadline(disabled, 2500);
  assert.equal(toolActive, false);
  assert.equal(rpcActive, false);
  await expected;
  assert.equal(adapter().options.config.providers[provider].models[0].contextWindow, 8192);
  assert.equal(await readFile(patchPath, 'utf8'), before, 'queued save produced no disk write');
});
