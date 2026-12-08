import { createHash } from 'node:crypto';
import { Script } from 'node:vm';

export const NATIVE_PACKAGE = '@deepseek-ai/dsh-client-ui-settings-models';
export const TOOLBAR_SLOT = 'model-batch.catalog-actions';
export const BRIDGE_VERSION = '2';
export const sha256 = value => createHash('sha256').update(value).digest('hex');

const FORMATTED_SHA = 'e111ecefea8262e0426f528864b9681d818068042e93d053bcb0b6884b317278';
const MINIFIED_SHA = '74b45c32a08a6aa367be684bf89212e0a3b7a2c3de1cc95ccbfe82045533ae31';

/** Supported native package versions and the SHA-256 of each release's lib/client.js. */
export const SUPPORTED_BUILDS = new Map([
  ['0.2.2-rc.1', FORMATTED_SHA],
  ['0.2.2-rc.2', MINIFIED_SHA],
  ['0.2.2-rc.3', MINIFIED_SHA],
  ['0.2.2-rc.4', MINIFIED_SHA],
  ['0.2.2-rc.5', MINIFIED_SHA],
]);

/** @returns {boolean} whether this exact native build is supported. */
export function isSupportedBuild(version, source) {
  const expected = SUPPORTED_BUILDS.get(version);
  return expected !== undefined && sha256(source) === expected;
}

function replaceExact(source, anchor, before, after, expected = 1) {
  const parts = source.split(before);
  if (parts.length !== expected + 1) {
    throw new Error(`Native Models toolbar anchor mismatch (${anchor}: expected ${expected}, got ${parts.length - 1}).`);
  }
  return parts.join(after);
}

const slotName = JSON.stringify(TOOLBAR_SLOT);
// The renderer's default div anchor is display:contents; unlike an inline
// span it can legitimately contain the toolbar's dialog and block descendants.
const slotDeclaration = `${slotName}: { kind: "list", scope: "root" },`;
const renderProp = `renderCatalogActions: share => renderSlot(${slotName}, share),`;
const toolbarChild = 'props.renderCatalogActions?.({ disabled: disabled || busy || candidates !== void 0 }) ?? null';

// A native retry policy may be normalized when an editor opens. Compare against
// that initial draft, NOT the raw persistence baseline used by native pathOps.
// The native baseline remains authoritative for what a later native Apply writes.
const providerHooks = `
const [dmbDraftBaseline, setDmbDraftBaseline] = (0, react.useState)(() => draft);
const [dmbRevision, setDmbRevision] = (0, react.useState)(null);
const [dmbRowsRevision, setDmbRowsRevision] = (0, react.useState)(null);
const dmbHasToolbar = props.configured === true && namespace.ns === "llm-pi-ai" && props.renderCatalogActions !== void 0;
const dmbLocallyDirty = dmbHasToolbar && (
  (keyDraft !== void 0 && keyDraft !== "") ||
  (draft !== dmbDraftBaseline && pathOps(settingsPath, dmbDraftBaseline, draft).length > 0)
);
(0, react.useEffect)(() => {
  if (dmbRevision === null || namespace.revision < dmbRevision || busy || listBusy) return;
  if (!dmbLocallyDirty && expectedRevision < dmbRevision) {
    const fresh = dmbReadDraft();
    setDraft(fresh);
    setDmbDraftBaseline(fresh);
    setCommittedOriginal(schema.getPath(namespace.user, settingsPath));
    setExpectedRevision(namespace.revision);
    setDmbRowsRevision(namespace.revision);
  }
  setDmbRevision(null);
}, [dmbRevision, namespace, busy, listBusy, dmbLocallyDirty, expectedRevision, schema, settingsPath]);
`;

// Both release shapes hold a string on input; newer builds also hold an object
// for a pending (or partially completed) key removal. Only the dirty boolean
// and the provider's public identity reach the extension seat; never probe/draft.
const modelProps = `
  dmbRowsRevision,
  renderCatalogActions: !dmbHasToolbar ? void 0 : state => props.renderCatalogActions({
    providerId: props.provider,
    displayName: props.displayName,
    settingsNs: namespace.ns,
    configured: true,
    disabled: disabled || state.disabled,
    dirty: dmbLocallyDirty || expectedRevision !== namespace.revision,
    onSaved: revision => {
      if (Number.isSafeInteger(revision) && revision > expectedRevision) {
        setDmbRevision(current => current === null ? revision : Math.max(current, revision));
      }
    }
  }),`;

// This revision participates in useModelRows, not an element key. Preserve row
// identity, disclosure, and the mounted toolbar/dialog; clear only input spelling
// so the refreshed capacity is shown even if a user previously typed an equal value.
const rowHooks = `
const [dmbSeenRowsRevision, setDmbSeenRowsRevision] = (0, react.useState)(dmbRowsRevision);
const dmbClearCapacityText = dmbSeenRowsRevision !== dmbRowsRevision;
if (dmbClearCapacityText) {
  for (const entry of entries) {
    if (entry.state.editing.size > 0) entry.state = { ...entry.state, editing: new Map() };
  }
  setDmbSeenRowsRevision(dmbRowsRevision);
}
`;

const formattedFetchTail = 'children: busy ? t("fetching") : t("fetchModels")\n\t\t\t\t\t\t\t})';
const minifiedFetchTail = 'children:busy?t(`fetching`):t(`fetchModels`)})';
const minifiedDraftReader = '()=>{const loaded=draftAt(schema,namespace,settingsPath);const policy=loaded[`retryPolicy`];'
  + 'if(!isRecord(policy)||policy[`mode`]!==void 0)return loaded;const path=[...settingsPath,`retryPolicy`];'
  + 'const node=schema.nodeAtPath(schema.rehydrate(namespace.schema),path);if(node===void 0)return loaded;'
  + 'const{mode}=retryPolicyDefaults(schema,node,schema.getPath(namespace.base,path));return{...loaded,retryPolicy:{...policy,mode}}}';

/** Each supported release shape has exact checked anchors; both emit the same bridge logic. */
const REWRITES = {
  [FORMATTED_SHA]: [
    ['slot declaration', 'children: {\n\t\t\t\t\t"settings.models.provider-card": {',
      `children: {\n${slotDeclaration}\n\t\t\t\t\t"settings.models.provider-card": {`],
    // Both saved-provider paths (setup and ordinary edit). Add-provider drafts never receive this prop.
    ['saved provider render', 'renderProviderEditor({\n', `renderProviderEditor({\n${renderProp}\n`, 2],
    ['provider configuration', 'function renderProviderEditor({ target, row, ...props }) {\n\t\t\treturn (0, react_jsx_runtime.jsx)(ProviderEditor, {',
      'function renderProviderEditor({ target, row, ...props }) {\n\t\t\treturn (0, react_jsx_runtime.jsx)(ProviderEditor, {\nconfigured: row.configured,'],
    ['provider draft initializer', 'const [draft, setDraft] = (0, react.useState)(() => draftAt(schema, namespace, settingsPath));',
      'const dmbReadDraft = () => draftAt(schema, namespace, settingsPath);\nconst [draft, setDraft] = (0, react.useState)(dmbReadDraft);'],
    ['provider revision state', 'const [expectedRevision, setExpectedRevision] = (0, react.useState)(() => namespace.revision);',
      'const [expectedRevision, setExpectedRevision] = (0, react.useState)(() => namespace.revision);' + providerHooks],
    ['provider disabled while synchronizing', 'const disabled = props.readOnly || busy;\n\t\t\tconst layout = layoutOf(namespace.ns);',
      'const disabled = props.readOnly || busy || dmbRevision !== null;\n\t\t\tconst layout = layoutOf(namespace.ns);'],
    ['native save draft baseline', 'setExpectedRevision(written.view.revision);\n\t\t\t\t\tsetDraft(next);',
      'setExpectedRevision(written.view.revision);\n\t\t\t\t\tsetDraft(next);\n\t\t\t\t\tsetDmbDraftBaseline(next);'],
    ['pi-ai editor props', 'catalogProvider: props.declared === true ? void 0 : props.provider,',
      'catalogProvider: props.declared === true ? void 0 : props.provider,' + modelProps],
    ['pi-ai row hook call', 'const rowState = useModelRows(models, onChange, disabled);',
      'const rowState = useModelRows(models, onChange, disabled, props.dmbRowsRevision);'],
    ['shared row hook signature', 'function useModelRows(models, onChange, disabled) {',
      'function useModelRows(models, onChange, disabled, dmbRowsRevision) {'],
    ['shared row cache state', 'const rows = entries.map((entry) => entry.state);\n\t\t\tif (stored.length !== models.length) setRows(rows);',
      rowHooks + 'const rows = entries.map((entry) => entry.state);\n\t\t\tif (dmbClearCapacityText || stored.length !== models.length) setRows(rows);'],
    ['adjacent Fetch toolbar child', formattedFetchTail + '\n\t\t\t\t\t\t]\n\t\t\t\t\t}),\n\t\t\t\t\tmodels.length === 0',
      formattedFetchTail + `,\n${toolbarChild}\n\t\t\t\t\t\t]\n\t\t\t\t\t}),\n\t\t\t\t\tmodels.length === 0`],
  ],
  [MINIFIED_SHA]: [
    ['slot declaration', 'children:{"settings.models.provider-card":{kind:`keyed`,scope:`root`}',
      `children:{${slotDeclaration}"settings.models.provider-card":{kind:\`keyed\`,scope:\`root\`}`],
    ['saved provider render', 'renderProviderEditor({target,row,namespace,schema,operations,t,readOnly:!state.writable,',
      `renderProviderEditor({target,row,namespace,schema,operations,t,readOnly:!state.writable,${renderProp}`, 2],
    ['provider configuration', 'function renderProviderEditor({target,row,...props}){return(0,react_jsx_runtime.jsx)(ProviderEditor,{',
      'function renderProviderEditor({target,row,...props}){return(0,react_jsx_runtime.jsx)(ProviderEditor,{configured:row.configured,'],
    ['provider draft initializer', `const[draft,setDraft]=(0,react.useState)(${minifiedDraftReader});`,
      `const dmbReadDraft=${minifiedDraftReader};const[draft,setDraft]=(0,react.useState)(dmbReadDraft);`],
    ['provider revision state', 'const[expectedRevision,setExpectedRevision]=(0,react.useState)(()=>namespace.revision);',
      'const[expectedRevision,setExpectedRevision]=(0,react.useState)(()=>namespace.revision);' + providerHooks],
    ['provider disabled while synchronizing', 'const disabled=props.readOnly||busy;const layout=layoutOf(namespace.ns);',
      'const disabled=props.readOnly||busy||dmbRevision!==null;const layout=layoutOf(namespace.ns);'],
    ['native save draft baseline', 'setExpectedRevision(written.view.revision);setDraft(next)',
      'setExpectedRevision(written.view.revision);setDraft(next);setDmbDraftBaseline(next)'],
    ['pi-ai editor props', 'catalogProvider:props.declared===true?void 0:props.provider,',
      'catalogProvider:props.declared===true?void 0:props.provider,' + modelProps],
    ['pi-ai row hook call', 'const rowState=useModelRows(models,onChange,disabled);',
      'const rowState=useModelRows(models,onChange,disabled,props.dmbRowsRevision);'],
    ['shared row hook signature', 'function useModelRows(models,onChange,disabled){',
      'function useModelRows(models,onChange,disabled,dmbRowsRevision){'],
    ['shared row cache state', 'const rows=entries.map(entry=>entry.state);if(stored.length!==models.length)setRows(rows);',
      rowHooks + 'const rows=entries.map(entry=>entry.state);if(dmbClearCapacityText||stored.length!==models.length)setRows(rows);'],
    ['adjacent Fetch toolbar child', minifiedFetchTail + ']}),models.length===0',
      minifiedFetchTail + `,${toolbarChild}]}),models.length===0`],
  ],
};

/**
 * Build a guarded extension of the existing bundle; never execute or write the native file.
 * @returns {string|null} the patched source, or null when the version or bytes are unsupported.
 */
export function buildNativeToolbar(source, version) {
  if (!isSupportedBuild(version, source)) return null;
  let next = source;
  for (const [anchor, before, after, count] of REWRITES[SUPPORTED_BUILDS.get(version)]) {
    next = replaceExact(next, anchor, before, after, count);
  }
  new Script(next, { filename: 'native-models-toolbar-checked.js' });
  return next;
}

const SOURCE_URL_TRAILER = /(?:\r?\n)?\/\/# sourceURL=[^\r\n]*(?:\r?\n)?$/;
const SOURCE_MAP_TRAILER = /(?:\r?\n)?\/\/# sourceMappingURL=[^\r\n]*(?:\r?\n)?$/;

/** Match the module carrier's executable framing without carrying an inaccurate source map. */
export function executable(source) {
  const cleaned = source.replace(SOURCE_URL_TRAILER, '').replace(SOURCE_MAP_TRAILER, '');
  return cleaned.endsWith('\n') ? cleaned : cleaned + '\n';
}

export function transformNativeCombo(combo, original, patched) {
  // The carrier adds a semicolon and newline to every bundle before appending the combo map.
  const before = executable(original) + ';\n';
  const after = executable(patched) + ';\n';
  return replaceExact(combo, 'carrier executable segment', before, after).replace(SOURCE_MAP_TRAILER, '\n');
}
