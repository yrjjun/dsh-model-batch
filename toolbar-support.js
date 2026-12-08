import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { BRIDGE_VERSION, NATIVE_PACKAGE, SUPPORTED_BUILDS, TOOLBAR_SLOT, buildNativeToolbar, sha256, transformNativeCombo } from './native-toolbar.js';

const pluginVersion = createRequire(import.meta.url)('./package.json').version;

export const inject = ['clientModules', 'webServer'];
const PREFIX = '/dmb-native-models/';
const MAX_ARTIFACTS = 12;

/**
 * Read-only, profile-scoped delivery adapter for one fingerprinted native bundle.
 * No installed DSH files, Loader entries, browser globals, or settings values are rewritten.
 * The ordinary native factory still renders the page; the only additions are a toolbar
 * slot and a clean-draft refresh after batch save. Refresh loads this generation.
 */
export async function apply(ctx) {
  let nativeVersion = null, nativeSha256 = null, original, patched;
  let patchError;
  const path = ctx.clientModules.clientPath(NATIVE_PACKAGE);
  if (path) {
    try {
      const manifest = JSON.parse(await readFile(resolve(dirname(path), '../package.json'), 'utf8'));
      if (manifest.name === NATIVE_PACKAGE) {
        nativeVersion = manifest.version;
        original = await readFile(path, 'utf8');
        nativeSha256 = sha256(original);
        try { patched = buildNativeToolbar(original, nativeVersion); }
        catch { patchError = 'The registered native build failed its toolbar contract.'; }
      } else { patchError = 'Unexpected native Models package identity.'; }
    } catch { patchError = 'The native Models build could not be read.'; }
  } else { patchError = 'Native Models UI is unavailable.'; }
  const initial = ctx.clientModules.graph().entries.find(entry => entry.id === NATIVE_PACKAGE);

  // Existing authorized callers can read the same Host preflight through the
  // tool or diagnostic page; no model data or synthetic Peer is needed.
  function publishHealth(read) {
    ctx.on('model-batch/toolbar-health', () => ({ version: pluginVersion, nativeVersion, ...read() }));
  }
  function statusResponse(request, data) {
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({
      version: pluginVersion, nativeVersion, nativeSha256, slot: TOOLBAR_SLOT,
      supportedBuilds: [...SUPPORTED_BUILDS.keys()], ...data,
    }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  }
  function degrade(reason) {
    const health = () => ({ compatible: false, degraded: true, transformed: 0, lastError: reason });
    publishHealth(health);
    ctx.logger?.warn(reason);
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix', path: PREFIX.slice(0, -1),
      resource: async request => {
        if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
        const pathname = new URL(request.url).pathname;
        if (pathname === PREFIX + 'status.json') {
          return statusResponse(request, health());
        }
        return new Response(null, { status: 404 });
      },
    }));
  }
  if (!patched || !initial) {
    const reason = patchError ?? (!initial ? 'Native Models has no active browser entry.' : `Native Models ${nativeVersion} is not a supported build.`);
    return degrade(`${reason} Toolbar disabled; the model_batch_config tool is independent.`);
  }
  const nativeRev = initial.rev;
  const bridgeHash = sha256(patched + BRIDGE_VERSION).slice(0, 24);
  const artifacts = new Map();
  let activeUrls = new Map();
  let compatible = true;
  let transformed = 0;
  let disposed = false;

  function synchronize() {
    const graph = ctx.clientModules.graph();
    const native = graph.entries.find(entry => entry.id === NATIVE_PACKAGE);
    compatible = !disposed && native?.rev === nativeRev && graph.release?.version === nativeVersion;
    const urls = new Map();
    if (compatible) {
      const candidates = [native.url, ...graph.batches.filter(batch => batch.entries.includes(NATIVE_PACKAGE)).map(batch => batch.url)];
      for (const source of new Set(candidates)) {
        if (typeof source !== 'string' || !source.startsWith('plugins/??')) continue;
        const id = sha256(bridgeHash + '\n' + source);
        const pathname = `${PREFIX}${id}.js`;
        if (!artifacts.has(pathname)) artifacts.set(pathname, { source, pathname, id, body: null, promise: null });
        urls.set(source, pathname.slice(1)); // Document-relative, preserving reverse-proxy mount paths.
      }
    }
    activeUrls = urls;
    if (artifacts.size > MAX_ARTIFACTS) {
      for (const [key, artifact] of artifacts) {
        if (artifacts.size <= MAX_ARTIFACTS) break;
        if (!artifact.promise && ![...urls.values()].includes(key.slice(1))) artifacts.delete(key);
      }
    }
    return urls;
  }

  async function materialize(artifact) {
    if (artifact.body) return artifact.body;
    if (artifact.promise) return artifact.promise;
    artifact.promise = (async () => {
      const response = await ctx.clientModules.fetchBundle(new Request(new URL(artifact.source, 'http://dsh.invalid/')));
      if (response.status !== 200) {
        await response.body?.cancel();
        throw new Error('Original native browser artifact is unavailable; refresh the page.');
      }
      const combo = await response.text();
      const result = transformNativeCombo(combo, original, patched);
      artifact.error = null;
      artifact.body = result;
      transformed += 1;
      return result;
    })();
    try { return await artifact.promise; }
    finally { artifact.promise = null; }
  }

  synchronize();
  const primaryUrl = activeUrls.get(initial.url);
  const primary = primaryUrl ? artifacts.get('/' + primaryUrl) : undefined;
  if (!primary) return degrade('The current native Models artifact is not eligible for the toolbar bridge.');
  // Validate both ways this Host can boot the editor BEFORE exposing any URLs.
  // There is normally one startup batch in addition to the standalone entry.
  // Later graph-only batch revisions are resolved on demand; originals remain available.
  const refs = new Set([primary.pathname, ...[...activeUrls.values()].map(ref => '/' + ref)]);
  try { for (const pathname of refs) await materialize(artifacts.get(pathname)); }
  catch { return degrade('Native Models carrier validation failed; the official UI will be served without the toolbar.'); }
  ctx.logger?.info?.(`Model batch toolbar ${pluginVersion}: verified native ${nativeVersion} (${nativeSha256.slice(0, 12)}), ${transformed} Host artifact(s)`);
  function currentHealth() {
    synchronize();
    const lastError = !compatible ? 'Native graph changed; reload the bridge to verify the new build.' :
      [...activeUrls.values()].map(url => artifacts.get('/' + url)?.error).find(Boolean) ?? null;
    return { compatible, degraded: !compatible || lastError !== null, transformed, lastError };
  }
  ctx.effect(() => ctx.clientModules.onGraphChanged(synchronize));
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix', path: PREFIX.slice(0, -1),
    resource: async request => {
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
      const pathname = new URL(request.url).pathname;
      if (pathname === PREFIX + 'status.json') {
        return statusResponse(request, { ...currentHealth(), artifacts: [...activeUrls.values()] });
      }
      synchronize();
      const artifact = artifacts.get(pathname);
      if (!artifact || !compatible || activeUrls.get(artifact.source) !== pathname.slice(1)) return new Response(null, { status: 404 });
      const headers = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store',
        'x-content-type-options': 'nosniff', 'x-dmb-native-toolbar': bridgeHash };
      if (request.method === 'HEAD') return new Response(null, { headers });
      try {
        const body = await materialize(artifact);
        return new Response(body, { headers });
      } catch {
        artifact.error = 'Native toolbar artifact validation failed; serving the original Host URL.';
        ctx.logger?.warn(artifact.error);
        // This URL came only from the local graph. Keep the original combo usable
        // even if the loader's single-entry fallback also points into this bridge.
        return new Response(null, { status: 307, headers: { location: '../' + artifact.source, 'cache-control': 'no-store' } });
      }
    },
  }));
  ctx.effect(() => ctx.webServer.tapIndex(html => {
    // A dedicated URL prevents an old immutable combo cache from supplying the former UI.
    // Replace only URLs the live graph already advertises for this exact native package.
    const urls = [...synchronize()].sort(([left], [right]) => right.length - left.length);
    for (const [source, target] of urls) {
      html = html.split(source.replaceAll('&', '&amp;')).join(target);
      html = html.split(source).join(target);
    }
    return html;
  }));
  publishHealth(currentHealth); // Only advertise success after both the index tap and the resource exist.
  ctx.effect(() => async () => {
    disposed = true;
    await Promise.allSettled([...artifacts.values()].flatMap(artifact => artifact.promise ? [artifact.promise] : []));
    activeUrls.clear(); artifacts.clear();
  });
}
