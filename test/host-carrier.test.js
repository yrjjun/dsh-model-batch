// Exercise the installed DSH carrier itself (not a reimplementation of its combo
// framing). Only the two loader records and the route-registration boundary are
// test inputs. No browser/React emulation, sockets, user profile or npm dependencies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Script } from 'node:vm';
import { apply as installBridge } from '../toolbar-support.js';
import { NATIVE_PACKAGE, TOOLBAR_SLOT } from '../native-toolbar.js';

const install = process.env.DSH_INSTALL_DIR;
const localId = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).name;

test('real DSH registry: rewritten boot HTML, individual entry and startup batch agree', {
  skip: !install && 'DSH_INSTALL_DIR is required for the installed Host carrier test',
}, async t => {
  const anchor = join(install, 'package.json');
  const host = createRequire(anchor);
  const { Context } = host('@deepseek-ai/cordis');
  const { ClientModuleRegistry, bootInjections } = host('@deepseek-ai/dsh-client-modules');
  const { renderIndexInjections } = host('@deepseek-ai/dsh-host-webserver');
  const root = new Context();
  const names = [host.resolve(NATIVE_PACKAGE), fileURLToPath(new URL('../index.js', import.meta.url))];
  root.provide('loader', { entries: () => names.map(name => ({
    options: { name }, fiber: {}, parent: { tree: { ctx: { baseUrl: pathToFileURL(anchor).href } } },
  })) });
  const registry = new ClientModuleRegistry(root);
  const graph = registry.graph();
  const native = graph.entries.find(e => e.id === NATIVE_PACKAGE);
  const local = graph.entries.find(e => e.id === localId);
  const batch = graph.batches.find(b => [localId, NATIVE_PACKAGE].every(id => b.entries.includes(id)));
  assert.ok(native && local && batch, 'the installed registry must compose both real packages');
  const original = renderIndexInjections('<html><head></head><body></body></html>', bootInjections(graph));
  const releases = [];
  let route, tap;
  t.after(async () => {
    for (const stop of releases.reverse()) await stop();
    await root.fiber.dispose();
  });
  await installBridge({ clientModules: registry, on: (event, callback) => root.on(event, callback), webServer: {
    register(value) { route = value; return () => { route = null; }; },
    tapIndex(fn) { tap = fn; return () => { tap = null; }; },
  }, effect(fn) { releases.push(fn()); } });
  const request = path => new Request(new URL(path, 'http://carrier.invalid/'));
  const status = await (await route.resource(request('dmb-native-models/status.json'))).json();
  assert.equal(status.nativeVersion, graph.release.version);
  assert.equal(status.compatible, true, status.lastError);
  assert.equal(status.degraded, false);
  assert.equal(status.transformed, 2, 'preflight validated the real standalone and startup entries before exposing bridge URLs');
  const { version, nativeVersion, compatible, degraded, transformed, lastError } = status;
  assert.deepEqual(root.bail('model-batch/toolbar-health'), { version, nativeVersion, compatible, degraded, transformed, lastError });
  const html = tap(original);
  assert.ok(!html.includes(native.url) && !html.includes(batch.url) && !html.includes(batch.url.replaceAll('&', '&amp;')));
  assert.ok(html.includes(local.url), 'the local plugin’s standalone fallback remains its genuine Host URL');
  const issued = status.artifacts;
  assert.equal(issued.length, 2);
  for (const ref of issued) {
    assert.ok(html.includes(ref), 'boot references the same URLs exposed by the handler');
    const response = await route.resource(request(ref));
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('x-dmb-native-toolbar'));
    const body = await response.text();
    assert.ok(body.includes(TOOLBAR_SLOT));
    new Script(body); // syntax only, never execute an entry
  }
  const after = await (await route.resource(request('dmb-native-models/status.json'))).json();
  assert.equal(after.transformed, 2);
  const unpatched = await (await registry.fetchBundle(request(native.url))).text();
  assert.ok(!unpatched.includes(TOOLBAR_SLOT), 'the native carrier was not modified in place');
});
