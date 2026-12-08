window.__ModuleLoader__.load({
  id: '@local/dsh-model-batch',
  factory(require) {
    'use strict';
    const React = require('react');
    const h = React.createElement;
    const NS = 'modelBatch';
    const PAGE_SIZE = 100;
    const EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
    const FIXED_LEVELS = ['minimal', 'low', 'medium', 'high'];
    const messages = {
      en: {
        title: 'Model batch editor',
        integratedHint: 'Open a window to select models and batch-edit their context, input types and reasoning options.',
        openBatch: 'Batch edit',
        pendingNativeHint: 'The native editor is busy. Finish its current action or wait for synchronization.',
        nativeDraftHint: 'Apply or cancel unsaved provider edits first. Reopen this provider editor if its configuration changed.',
        closePopup: 'Close',
        popupHint: 'Closing the window discards unsaved drafts. Only the explicit save action writes configuration.',
        popupSaving: 'Saving configuration. Please wait before closing this window.',
        popupUnavailable: 'This browser could not open the dialog. Please use a current browser and try again.',
        subtitle: 'Select models from this provider, then preview only the fields you want to change.',
        capabilityNote: 'These settings declare capabilities to DSH; they do not increase the actual capabilities of a model.',
        providerStep: 'Select models',
        provider: 'Provider',
        chooseProvider: 'Choose a configured provider',
        refreshProviders: 'Reload providers',
        refreshModels: 'Reload models',
        noProviders: 'No configured pi-ai providers were found.',
        chooseFirst: 'Choose a provider to load its models. No model is selected automatically.',
        catalog: 'Catalog',
        explicit: 'Configured',
        search: 'Filter loaded models',
        searchPlaceholder: 'Model name or exact ID',
        scopeNote: 'Selections stay selected when filtered out. Only checked models in this provider can be changed.',
        loaded: 'Loaded',
        matches: 'Matches',
        selected: 'Selected',
        limit: 'Batch limit',
        hiddenSelected: 'Selected outside this filter',
        selectFiltered: 'Select all eligible filtered models',
        clearFiltered: 'Clear filtered selection',
        clearAll: 'Clear all selections',
        tooMany: 'Selecting this entire filter would exceed the batch limit. Narrow the filter or select individual models; nothing is silently truncated.',
        truncated: 'The Host returned only part of this provider’s models. Filtering and “select all” cover the loaded models only; unloaded models will not change.',
        removed: 'Previously selected models were removed from the selection because they are missing or now have errors',
        model: 'Model',
        context: 'Context window',
        input: 'Input types',
        reasoning: 'Reasoning options',
        selectModel: 'Select model',
        inherited: 'Inherited / unknown',
        hidden: 'Hidden',
        none: 'None',
        noMatches: 'No models match this filter.',
        noModels: 'This provider returned no models.',
        previous: 'Previous',
        next: 'Next',
        page: 'Page',
        showing: 'Showing',
        fieldsStep: 'Choose fields to change',
        keepNote: 'Unchecked fields are kept as they are. These are batch edits, not per-model forms.',
        changeContext: 'Change context window',
        contextValue: 'New context window',
        contextHint: 'Batch units are binary: 128K = 131072 tokens; 1M = 1048576. Enter an exact token count to avoid rounding or confusion with the native editor.',
        fixedLevels: 'The selection includes a Gemini model or a model with an unconfirmed protocol. Choose minimal, low, medium or high with a matching request value. Uncheck any other levels.',
        offOnly: 'A replacement needs a thinking level, not just off. To remove all levels, choose Hide reasoning options.',
        changeInput: 'Change supported input types',
        textInput: 'Text',
        imageInput: 'Image',
        inputHint: 'Select at least one type. The selected types replace the current declaration.',
        reasoningMode: 'Reasoning option changes',
        keep: 'Keep existing options',
        hide: 'Hide reasoning options',
        replace: 'Replace reasoning options',
        append: 'Add missing reasoning levels',
        hideNote: 'Hiding reasoning options does not guarantee that the upstream model stops reasoning.',
        replaceNote: 'Replace with exactly the checked levels and their request values. Unchecked levels are removed.',
        appendNote: 'Only add checked levels that are missing. Existing levels keep their current request values.',
        effort: 'Level',
        wire: 'Request value (wire)',
        offHint: 'Levels are prefilled with the built-in default (the level name, as the official model editor does). Leave off blank to omit the upstream parameter. Every other checked level needs a non-empty request value. Edit a value only when the provider expects something else.',
        offPlaceholder: 'Empty means null',
        wirePlaceholder: 'Provider request value',
        previewStep: 'Preview and save',
        previewNote: 'Preview does not write configuration. Changing the provider, selection, or fields invalidates the preview.',
        preview: 'Preview selected changes',
        previewAgain: 'Preview again',
        missingSelection: 'Select at least one model.',
        noPatch: 'Choose at least one field to change.',
        missingContext: 'Enter the new context window.',
        missingInput: 'Select at least one input type.',
        missingEfforts: 'Select at least one reasoning level.',
        missingWire: 'Enter a request value for every checked level except off.',
        reloadRequired: 'Reload models and preview again before saving. Your field draft is preserved.',
        changed: 'Models with changes',
        unchanged: 'Unchanged',
        expires: 'Preview expires',
        expired: 'This preview has expired. Preview again to create a new save plan.',
        noChange: 'The selected models already match this patch. There is nothing to save.',
        before: 'Before',
        after: 'After',
        field: 'Field',
        savePrefix: 'Save changes to these',
        saveSuffix: 'models',
        saveNote: 'Only the changes in this preview are saved. Unselected models are untouched.',
        saved: 'Saved',
        savedFields: 'Changed fields',
        saving: 'Saving…',
        loadingProviders: 'Loading providers…',
        loadingModels: 'Loading models…',
        previewing: 'Preparing preview…',
        failed: 'The operation failed',
        retry: 'Retry',
        saveFailed: 'The save was not confirmed. It will not be retried automatically. Reload and preview again; your draft is preserved.',
        denied: 'This editor requires permission to change settings. The Host also restricts this operation to the owner.',
        snapshotNote: 'If the configuration snapshot plugin is installed, you can use it to undo changes. This editor does not create its own backups.',
        invalidResponse: 'The Host returned an unexpected response.',
      },
      zh: {
        title: '模型批量配置',
        integratedHint: '点击按钮，在弹窗中勾选模型并批量修改上下文、支持类型和思考档位。',
        openBatch: '批量修改',
        pendingNativeHint: '原生编辑器正在处理其他操作，请先完成当前操作或等待同步。',
        nativeDraftHint: '请先应用或取消当前供应商的未保存修改；若配置已更新，请重新打开供应商编辑区。',
        closePopup: '关闭',
        popupHint: '关闭窗口会丢弃未保存草稿；只有主动点击保存才会写入配置。',
        popupSaving: '正在保存配置，请等待保存完成后再关闭窗口。',
        popupUnavailable: '当前浏览器未能打开弹窗，请使用新版浏览器后重试。',
        subtitle: '勾选当前供应商中需要修改的模型，再预览你明确选中的修改字段。',
        capabilityNote: '此处只声明 DSH 能力，不会提升模型的实际能力。',
        providerStep: '选择模型',
        provider: '供应商',
        chooseProvider: '请选择已配置的供应商',
        refreshProviders: '重新读取供应商',
        refreshModels: '重新读取模型',
        noProviders: '没有找到已配置的 pi-ai 供应商。',
        chooseFirst: '先选择一家供应商以读取模型，不会自动勾选任何模型。',
        catalog: '目录模型',
        explicit: '显式配置',
        search: '筛选已加载的模型',
        searchPlaceholder: '模型名称或精确 ID',
        scopeNote: '筛选不会取消已勾选项。只有这家供应商中勾选的模型才会修改。',
        loaded: '已加载',
        matches: '筛选结果',
        selected: '已选',
        limit: '批量上限',
        hiddenSelected: '筛选范围外已选',
        selectFiltered: '勾选全部可用筛选结果',
        clearFiltered: '清空筛选结果中的勾选',
        clearAll: '清空所有勾选',
        tooMany: '勾选全部筛选结果会超出批量上限。请缩小筛选范围或逐项选择，不会静默截断。',
        truncated: 'Host 只返回了这家供应商的部分模型。筛选和全选仅涵盖已加载模型，未加载的模型不会修改。',
        removed: '部分原先勾选的模型已不存在或出现错误，已从勾选中移除',
        model: '模型',
        context: '上下文容量',
        input: '输入支持',
        reasoning: '思考档位',
        selectModel: '勾选模型',
        inherited: '继承 / 未知',
        hidden: '已隐藏',
        none: '无',
        noMatches: '没有符合筛选条件的模型。',
        noModels: '这家供应商没有返回模型。',
        previous: '上一页',
        next: '下一页',
        page: '页',
        showing: '当前显示',
        fieldsStep: '选择修改字段',
        keepNote: '未勾选的字段保持原样。这些修改会应用于所选模型，无需逐个编辑。',
        changeContext: '修改上下文容量',
        contextValue: '新的上下文容量',
        contextHint: '批量编辑按二进制换算：128K = 131072、1M = 1048576 tokens，与原生编辑器的十进制不同。也可直接输入准确的 token 数。',
        fixedLevels: '所选模型包含 Gemini 或协议未确认的模型。请选择 minimal、low、medium、high 并使用同名请求值；请取消其他已勾选的档位。',
        offOnly: '替换后的档位不能只有 off。请至少选一个思考档位，或选择「隐藏思考选项」。',
        changeInput: '修改输入支持类型',
        textInput: '文本 text',
        imageInput: '图像 image',
        inputHint: '至少选择一种类型，所选类型将替换现有声明。',
        reasoningMode: '思考选项修改方式',
        keep: '保持现有选项',
        hide: '隐藏思考选项',
        replace: '替换思考档位',
        append: '增补缺少的思考档位',
        hideNote: '隐藏思考选项不保证关闭上游模型的思考。',
        replaceNote: '用勾选档位及其请求值完整替换现有选项，未勾选的档位会被移除。',
        appendNote: '只增补当前缺少的勾选档位，已有档位的请求值不会被覆盖。',
        effort: '档位',
        wire: '请求值（wire）',
        offHint: '各档位已按内置默认值预填（档位名，与官方模型编辑器一致）。off 留空会存为 null，上游请求不发送该参数；其余勾选档位必须为非空请求值。仅当供应商要求别的取值时才需要修改。',
        offPlaceholder: '留空表示 null',
        wirePlaceholder: '供应商接收的请求值',
        previewStep: '预览差异并保存',
        previewNote: '预览不会写入配置。供应商、勾选目标或修改字段变化后，原预览立即失效。',
        preview: '预览所选模型的变更',
        previewAgain: '重新预览',
        missingSelection: '请至少勾选一个模型。',
        noPatch: '请至少选择一个要修改的字段。',
        missingContext: '请填写新的上下文容量。',
        missingInput: '请至少选择一种输入类型。',
        missingEfforts: '请至少勾选一个思考档位。',
        missingWire: '除 off 外，每个勾选档位都必须填写请求值。',
        reloadRequired: '请重新读取模型并预览后再保存，字段草稿会保留。',
        changed: '有变更的模型',
        unchanged: '无变化',
        expires: '预览到期时间',
        expired: '预览已过期，请重新预览以生成新的保存计划。',
        noChange: '所选模型已经符合这些设置，无需保存。',
        before: '修改前',
        after: '修改后',
        field: '字段',
        savePrefix: '保存这',
        saveSuffix: '个模型的变更',
        saveNote: '只保存本次预览中的变更，未勾选的模型保持不动。',
        saved: '已保存',
        savedFields: '变更字段数',
        saving: '正在保存…',
        loadingProviders: '正在读取供应商…',
        loadingModels: '正在读取模型…',
        previewing: '正在生成预览…',
        failed: '操作失败',
        retry: '重试',
        saveFailed: '未能确认保存结果，不会自动重试写入。请重新读取并预览，草稿已保留。',
        denied: '此编辑器需要修改设置的权限，Host 还会将此操作限制为所有者本人。',
        snapshotNote: '安装了配置快照插件时，可通过该插件撤销变更；此编辑器不自行创建备份。',
        invalidResponse: 'Host 返回了不符合约定的响应。',
      },
    };
    const css = `
.dmb-integrated{display:inline-flex;min-width:0;align-items:center;font-size:12px;color:var(--dsw-alias-label-primary)}
.dmb-toolbar-button{min-height:28px;min-width:0;padding:0;border:0;background:transparent;font:inherit;line-height:1.5;color:var(--dsw-alias-brand-primary);cursor:pointer;white-space:nowrap}
.dmb-toolbar-button:hover:not([aria-disabled=true]){text-decoration:underline}
.dmb-toolbar-button[aria-disabled=true]{opacity:.5;cursor:not-allowed}
.dmb-toolbar-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:4px;border-radius:3px}
.dmb-dialog{box-sizing:border-box;width:min(1000px,calc(100vw - 40px));max-width:none;max-height:calc(100dvh - 48px);padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:inherit;box-shadow:0 16px 60px color-mix(in srgb,var(--dsw-alias-label-secondary) 24%,transparent)}
.dmb-dialog[open]{display:flex;flex-direction:column}
.dmb-dialog::backdrop{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 40%,transparent)}
.dmb-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 22px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.dmb-dialog-heading{font-size:18px;font-weight:600;margin:0}
.dmb-dialog-body{min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px 22px 22px}
.dmb-dialog-status{color:var(--dsw-alias-label-secondary);font-size:12px;margin:0;padding:10px 22px;background:var(--dsw-alias-bg-layer-2);flex:none}
.dmb-dialog :focus-visible,.dmb-launcher :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
@media(max-width:600px){.dmb-dialog{width:calc(100vw - 24px);max-height:calc(100dvh - 24px)}.dmb-dialog-head{padding:14px}.dmb-dialog-body{padding:12px 14px}.dmb-dialog-heading{font-size:16px}}
.dmb-root{min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55;box-sizing:border-box}
.dmb-root *{box-sizing:border-box}
.dmb-container{margin:0;padding:8px 0 20px}
.dmb-header{margin-bottom:20px}
.dmb-title{font-size:21px;line-height:1.35;margin:0 0 8px;font-weight:650}
.dmb-subtitle{margin:0 0 10px;color:var(--dsw-alias-label-secondary);font-size:14px}
.dmb-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin:8px 0;overflow-wrap:anywhere}
.dmb-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;margin:16px 0;padding:18px 20px}
.dmb-heading{font-size:15px;margin:0 0 10px;font-weight:600;display:flex;align-items:center;gap:10px}
.dmb-step{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px}
.dmb-controls{border:0;margin:0;padding:0;min-width:0}
.dmb-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dmb-toolbar{margin:12px 0}
.dmb-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.dmb-grow{flex:1;min-width:200px}
.dmb-label{font-weight:550}
.dmb-control,.dmb-button{font:inherit;min-height:36px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);padding:7px 10px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base)}
.dmb-control{width:100%;min-width:0}
.dmb-select{max-width:100%}
.dmb-button{cursor:pointer;flex-shrink:0;background:var(--dsw-alias-bg-layer-2);font-weight:500}
.dmb-button:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.dmb-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:650}
.dmb-button:disabled,.dmb-control:disabled{opacity:.5;cursor:not-allowed}
.dmb-root :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
.dmb-check{display:inline-flex;align-items:center;gap:8px;min-height:30px;cursor:pointer}
.dmb-checkbox{width:16px;height:16px;margin:0;flex-shrink:0;accent-color:var(--dsw-alias-brand-primary)}
.dmb-checkbox:disabled{cursor:not-allowed;opacity:.5}
.dmb-stats{display:flex;gap:8px 18px;flex-wrap:wrap;margin:10px 0;color:var(--dsw-alias-label-secondary);font-size:12px}
.dmb-stats strong{color:var(--dsw-alias-label-primary);font-weight:650}
.dmb-table-scroll{overflow-x:auto;margin-top:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.dmb-table{border-collapse:collapse;width:100%;min-width:670px;font-size:12px}
.dmb-table th{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-weight:550;text-align:left;white-space:nowrap}
.dmb-table td,.dmb-table th{padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top}
.dmb-table tr:last-child td{border-bottom:0}
.dmb-table tbody tr:hover{background:var(--dsw-alias-bg-layer-2)}
.dmb-selected{background:var(--dsw-alias-bg-layer-2)}
.dmb-model-name{font-weight:550;overflow-wrap:anywhere}
.dmb-model-id{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;max-width:260px}
.dmb-tag{display:inline-block;font-size:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;padding:0 5px;margin-top:4px;color:var(--dsw-alias-label-secondary)}
.dmb-cell-check{width:38px}
.dmb-pagination{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px}
.dmb-edit-block{padding:14px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.dmb-edit-block:first-of-type{border-top:0}
.dmb-edit-content{margin-top:10px;max-width:620px}
.dmb-short{max-width:280px}
.dmb-efforts{display:grid;grid-template-columns:130px minmax(140px,1fr);gap:8px 12px;align-items:center;margin-top:12px}
.dmb-effort-head{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dmb-alert{border:1px solid var(--dsw-alias-border-l2);border-left:3px solid var(--dsw-alias-state-warn-primary);border-radius:7px;padding:10px 12px;margin:12px 0;background:var(--dsw-alias-bg-layer-2);overflow-wrap:anywhere}
.dmb-error{border-left-color:var(--dsw-alias-state-error-primary)}
.dmb-success{border-left-color:var(--dsw-alias-state-success-primary)}
.dmb-error-text{color:var(--dsw-alias-state-error-primary);font-size:12px;overflow-wrap:anywhere}
.dmb-empty{padding:24px 8px;color:var(--dsw-alias-label-secondary);text-align:center}
.dmb-diff{margin:10px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base)}
.dmb-diff summary{padding:12px;cursor:pointer;overflow-wrap:anywhere}
.dmb-diff-content{padding:0 12px 12px}
.dmb-diff-table{min-width:580px;table-layout:fixed}
.dmb-diff-table th:first-child{width:24%}
.dmb-json{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.dmb-footer{margin-top:18px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:16px}
.dmb-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(max-width:600px){.dmb-container{padding:8px 0 20px}
.dmb-card{padding:16px 14px}
.dmb-grow{min-width:150px}
.dmb-toolbar .dmb-button,.dmb-toolbar-button{white-space:normal}
.dmb-efforts{grid-template-columns:95px minmax(120px,1fr)}
.dmb-pagination{align-items:flex-start}
.dmb-title{font-size:19px}}
`;

    // The built-in model editor defaults a level's request value to the level name
    // (`level === 'off' ? null : level`) and the pi-ai catalog maps 2685 of its 2706
    // levels the same way. Prefill identically so a checked level is usable without
    // typing a vendor value by hand; an explicit edit still overrides the default.
    function defaultWire(id) {
      return id === 'off' ? '' : id;
    }

    function initialDraft() {
      return {
        contextEnabled: false, contextValue: '', inputEnabled: false,
        text: true, image: false, reasoning: 'keep',
        efforts: Object.fromEntries(EFFORTS.map(id => [id, { checked: false, wire: defaultWire(id) }])),
      };
    }

    // Keep omitted fields omitted. The Host is the authority for value validation.
    function buildPatch(draft, fixedLevels) {
      const patch = {};
      if (draft.contextEnabled) {
        if (!draft.contextValue.trim()) return { issue: 'missingContext' };
        patch.contextWindow = draft.contextValue.trim();
      }
      if (draft.inputEnabled) {
        patch.input = ['text', 'image'].filter(type => draft[type]);
        if (!patch.input.length) return { issue: 'missingInput' };
      }
      if (draft.reasoning !== 'keep') {
        patch.reasoning = { mode: draft.reasoning };
        if (draft.reasoning !== 'hide') {
          const efforts = {};
          for (const id of EFFORTS) {
            const entry = draft.efforts[id];
            if (!entry.checked) continue;
            const wire = entry.wire.trim();
            if (fixedLevels && (!FIXED_LEVELS.includes(id) || wire !== id)) return { issue: 'fixedLevels' };
            if (!wire && id !== 'off') return { issue: 'missingWire' };
            efforts[id] = wire || null;
          }
          if (!Object.keys(efforts).length) return { issue: 'missingEfforts' };
          if (draft.reasoning === 'replace' && Object.keys(efforts).every(id => id === 'off')) return { issue: 'offOnly' };
          patch.reasoning.efforts = efforts;
        }
      }
      return Object.keys(patch).length ? { patch } : { issue: 'noPatch' };
    }

    function isConflict(code) {
      return /conflict|revision|stale|expired|plan_not_found|plan_missing/i.test(String(code || ''));
    }

    function json(value) {
      return value === undefined ? '—' : JSON.stringify(value, null, 2);
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'en', messages.en));
        ctx.effect(() => ctx.locale.register(NS, 'zh', messages.zh));

        function ModelBatchEditor(props) {
          const t = props.t;
          const canMutate = props.useRemoteAccess('settings/mutate');
          const uid = 'dmb-' + React.useId().replace(/:/g, '');
          const provider = props.providerId;
          const [modelList, setModelList] = React.useState(null);
          const [selected, setSelected] = React.useState(() => new Set());
          const [query, setQuery] = React.useState('');
          const [page, setPage] = React.useState(0);
          const [draft, setDraft] = React.useState(initialDraft);
          const [preview, setPreview] = React.useState(null);
          const [expired, setExpired] = React.useState(false);
          const [busy, setBusy] = React.useState('');
          const [error, setError] = React.useState(null);
          const [notice, setNotice] = React.useState(null);
          const [needsReload, setNeedsReload] = React.useState(false);
          const [removed, setRemoved] = React.useState(0);
          const mounted = React.useRef(false);
          const controller = React.useRef(null);
          const sequence = React.useRef(0);
          const generation = React.useRef(0);
          const busyRef = React.useRef('');
          const accessRef = React.useRef(canMutate);
          const selectedRef = React.useRef(selected);
          const providerRef = React.useRef(provider);
          accessRef.current = canMutate;
          selectedRef.current = selected;

          function setActivity(action) {
            busyRef.current = action;
            if (props.onBusyChange) props.onBusyChange(action);
            setBusy(action);
          }

          function invalidatePreview() {
            generation.current += 1;
            setPreview(null);
            setExpired(false);
          }

          // Synchronous lock prevents repeated clicks before React commits a render.
          // Every reply is tied to both an operation sequence and the draft generation.
          async function rpc(request) {
            if (!mounted.current || busyRef.current || !accessRef.current) return null;
            const serial = ++sequence.current;
            const version = generation.current;
            const abort = new AbortController();
            controller.current = abort;
            setActivity(request.action);
            setError(null);
            const current = () => mounted.current && serial === sequence.current &&
              version === generation.current && !abort.signal.aborted && accessRef.current;
            try {
              const result = await ctx.connection.rpc.call('/model-batch', 'config', request, abort.signal);
              if (!current()) return null;
              if (!result || result.ok !== true) {
                const remote = result && result.error;
                const failure = new Error(remote && remote.message || '');
                failure.code = remote && remote.code || 'RPC_ERROR';
                throw failure;
              }
              const value = result.value;
              if (!value || value.action !== request.action ||
                (request.provider && value.provider !== request.provider)) {
                const failure = new Error('');
                failure.code = 'INVALID_RESPONSE';
                throw failure;
              }
              return value;
            } catch (failure) {
              if (!current()) return null;
              const code = String(failure && failure.code || 'RPC_ERROR');
              setError({ action: request.action, code, message: String(failure && failure.message || '') });
              if (request.action === 'apply' || isConflict(code)) {
                setNeedsReload(true);
                invalidatePreview();
              }
              return null;
            } finally {
              if (mounted.current && serial === sequence.current) {
                controller.current = null;
                setActivity('');
              }
            }
          }

          async function loadModels(id, preserve) {
            if (!id || busyRef.current || !mounted.current || !accessRef.current) return;
            invalidatePreview();
            setNeedsReload(true);
            const version = generation.current;
            const value = await rpc({ action: 'list', provider: id });
            if (!value || !mounted.current || !accessRef.current ||
              providerRef.current !== id || version !== generation.current) return;
            if (!Array.isArray(value.models) || !Number.isFinite(value.revision)) {
              setError({ action: 'list', code: 'INVALID_RESPONSE', message: '' });
              setNeedsReload(true);
              return;
            }
            const allowed = new Set(value.models.filter(model => !model.error).map(model => model.id));
            const old = selectedRef.current;
            const kept = preserve ? new Set([...old].filter(model => allowed.has(model))) : new Set();
            selectedRef.current = kept;
            setSelected(kept);
            setRemoved(preserve ? old.size - kept.size : 0);
            setModelList(value);
            setNeedsReload(false);
            setPage(0);
          }

          React.useEffect(() => {
            mounted.current = true;
            return () => {
              mounted.current = false;
              sequence.current += 1;
              if (controller.current) controller.current.abort();
              controller.current = null;
              busyRef.current = '';
              if (props.onBusyChange) props.onBusyChange('');
            };
          }, []);

          React.useEffect(() => {
            if (canMutate) {
              void loadModels(provider, false);
            } else {
              sequence.current += 1;
              if (controller.current) controller.current.abort();
              controller.current = null;
              setActivity('');
              invalidatePreview();
            }
            // Locale changes intentionally do not reload or remount the editor.
          }, [canMutate]);

          React.useEffect(() => {
            if (!preview) return undefined;
            const remaining = Date.parse(preview.expiresAt) - Date.now();
            if (!Number.isFinite(remaining) || remaining <= 0) {
              setExpired(true);
              return undefined;
            }
            const timer = setTimeout(() => setExpired(true), Math.min(remaining, 2147483647));
            return () => clearTimeout(timer);
          }, [preview]);

          const models = modelList ? modelList.models : [];
          const maxTargets = Math.min(500, modelList && modelList.maxTargets || 500);
          const filtered = React.useMemo(() => {
            const needle = query.trim().toLowerCase();
            return models.filter(model => !needle || String(model.id).toLowerCase().includes(needle) ||
              String(model.name || '').toLowerCase().includes(needle));
          }, [models, query]);
          const eligible = filtered.filter(model => !model.error);
          const additional = eligible.filter(model => !selected.has(model.id)).length;
          const overLimit = selected.size + additional > maxTargets;
          const filteredSelected = filtered.filter(model => selected.has(model.id)).length;
          const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
          const currentPage = Math.min(page, totalPages - 1);
          const pageModels = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
          // Never silently discard draft values when the selected protocols change.
          const fixedLevels = models.some(model => selected.has(model.id) && (!model.api || model.api === 'google-generative-ai'));
          const result = buildPatch(draft, fixedLevels);
          const issue = !selected.size ? 'missingSelection' : result.issue;
          const disabled = Boolean(busy) || !canMutate;
          const selectedProvider = { id: provider, name: props.displayName || provider };
          const previewValid = preview && preview.generation === generation.current &&
            preview.provider === provider && !expired && Date.parse(preview.expiresAt) > Date.now() && !needsReload;
          const canPreview = !disabled && Boolean(modelList) && !issue && !needsReload && selected.size <= maxTargets;

          function updateDraft(change) {
            if (busyRef.current) return;
            invalidatePreview();
            setNotice(null);
            setDraft(previous => ({ ...previous, ...change }));
          }

          function updateEffort(id, change) {
            if (busyRef.current) return;
            invalidatePreview();
            setNotice(null);
            setDraft(previous => {
              const next = { ...previous.efforts[id], ...change };
              // Checking a level that has no request value restores the built-in default
              // instead of failing the patch with a missing-wire issue. Typing is never
              // overridden, so a cleared field stays cleared.
              if (change.checked === true && !next.wire.trim() && id !== 'off') next.wire = defaultWire(id);
              return { ...previous, efforts: { ...previous.efforts, [id]: next } };
            });
          }

          function changeSelection(next) {
            if (busyRef.current || next.size > maxTargets) return;
            invalidatePreview();
            setNotice(null);
            selectedRef.current = next;
            setSelected(next);
          }

          async function makePreview() {
            if (!canPreview || busyRef.current) return;
            invalidatePreview();
            setNotice(null);
            const version = generation.current;
            const value = await rpc({ action: 'preview', provider,
              models: [...selectedRef.current], revision: modelList.revision, patch: result.patch });
            if (!value || !mounted.current || !accessRef.current || version !== generation.current) return;
            if (typeof value.planId !== 'string' || !value.planId || !Array.isArray(value.changes) ||
              value.selected !== selectedRef.current.size || !Number.isInteger(value.changed) ||
              value.changed < 0 || value.changed > value.selected ||
              !value.changes.every(change => selectedRef.current.has(change.id) && Array.isArray(change.fields)) ||
              !Number.isFinite(Date.parse(value.expiresAt))) {
              setError({ action: 'preview', code: 'INVALID_RESPONSE', message: '' });
              return;
            }
            setPreview({ ...value, generation: version });
            setExpired(Date.parse(value.expiresAt) <= Date.now());
          }

          async function savePreview() {
            // This is the only call site for apply; neither an effect nor a retry calls it.
            if (busyRef.current || !canMutate || !previewValid || preview.changed <= 0 ||
              preview.generation !== generation.current || Date.parse(preview.expiresAt) <= Date.now()) return;
            const id = provider;
            const value = await rpc({ action: 'apply', planId: preview.planId });
            if (!value || !mounted.current || !accessRef.current) return;
            if (value.provider !== id || (value.status !== 'saved' && value.status !== 'no-change')) {
              invalidatePreview();
              setNeedsReload(true);
              setError({ action: 'apply', code: 'INVALID_RESPONSE', message: '' });
              return;
            }
            invalidatePreview();
            setNotice(value);
            setNeedsReload(true);
            if (props.onSaved && Number.isSafeInteger(value.revision)) props.onSaved(value.revision);
            await loadModels(id, true);
          }

          function retryReadOrPreview() {
            if (busyRef.current) return;
            if (needsReload || error && (error.action === 'list' || error.action === 'apply')) {
              void loadModels(provider, true);
            } else {
              void makePreview();
            }
          }

          function checkbox(id, checked, onChange, label, extra) {
            return h('label', { className: 'dmb-check', htmlFor: id },
              h('input', { ...extra, className: 'dmb-checkbox', type: 'checkbox', id,
                checked, onChange: event => onChange(event.target.checked) }), label);
          }
          function stat(label, count) {
            return h('span', { key: label }, t(label), ': ', h('strong', null, String(count)));
          }
          function heading(number, key) {
            return h('h2', { className: 'dmb-heading' }, h('span', { className: 'dmb-step', 'aria-hidden': true }, number), t(key));
          }
          function fieldName(field) {
            return field === 'contextWindow' ? t('context') : field === 'input' ? t('input') :
              field === 'reasoningEfforts' ? t('reasoning') : field;
          }
          function reasoningText(model) {
            if (model.reasoningEfforts === false) return t('hidden');
            if (model.reasoningEfforts == null) return t('inherited');
            return Array.isArray(model.effortIds) && model.effortIds.length ? model.effortIds.join(', ') : t('none');
          }

          return h('div', { className: 'dmb-root' },
            h('style', null, css),
            h('div', { className: 'dmb-container' },
              h('header', { className: 'dmb-header' },
                h('p', { className: 'dmb-subtitle' }, t('subtitle')),
                h('p', { className: 'dmb-note' }, t('capabilityNote'))),
              !canMutate && h('div', { className: 'dmb-alert', role: 'status' }, t('denied')),
              h('div', { role: 'status', 'aria-live': 'polite', 'aria-atomic': true },
                busy && h('p', { className: 'dmb-note' }, t({ providers: 'loadingProviders', list: 'loadingModels', preview: 'previewing', apply: 'saving' }[busy]))),
              error && h('div', { className: 'dmb-alert dmb-error', role: 'alert' },
                h('strong', null, t('failed'), ' · ', error.code),
                h('div', null, error.message || t('invalidResponse')),
                (needsReload || error.action === 'apply') && h('p', { className: 'dmb-note' }, t(error.action === 'apply' ? 'saveFailed' : 'reloadRequired')),
                h('button', { className: 'dmb-button', type: 'button', disabled,
                  onClick: retryReadOrPreview }, t(needsReload || error.action === 'apply' || error.action === 'list' ? 'refreshModels' : 'retry'))),
              notice && h('div', { className: 'dmb-alert dmb-success', role: 'status' },
                h('strong', null, t(notice.status === 'saved' ? 'saved' : 'noChange')),
                h('div', { className: 'dmb-stats' }, stat('selected', notice.selected), stat('changed', notice.changed), stat('savedFields', notice.fields))),

              h('section', { className: 'dmb-card' }, heading('1', 'providerStep'),
                h('fieldset', { className: 'dmb-controls', disabled },
                  h('div', { className: 'dmb-row' },
                    h('div', { className: 'dmb-field dmb-grow' },
                      h('span', { className: 'dmb-label' }, t('provider')),
                      h('strong', null, selectedProvider.name),
                      selectedProvider.name !== provider && h('span', { className: 'dmb-model-id' }, provider)),
                    h('button', { className: 'dmb-button', type: 'button', disabled: !provider,
                      onClick: () => loadModels(provider, true) }, t('refreshModels'))),
                  modelList && h(React.Fragment, null,
                    h('div', { className: 'dmb-field dmb-toolbar' },
                      h('label', { className: 'dmb-label', htmlFor: uid + '-search' }, t('search')),
                      h('input', { className: 'dmb-control', type: 'search', id: uid + '-search', value: query,
                        placeholder: t('searchPlaceholder'), onChange: event => { setQuery(event.target.value); setPage(0); } })),
                    h('p', { className: 'dmb-note' }, t('scopeNote')),
                    h('div', { className: 'dmb-stats', 'aria-live': 'polite' },
                      stat('loaded', models.length + ' / ' + modelList.total), stat('matches', filtered.length),
                      stat('selected', selected.size), stat('limit', maxTargets),
                      selected.size > filteredSelected && stat('hiddenSelected', selected.size - filteredSelected)),
                    h('div', { className: 'dmb-row dmb-toolbar' },
                      h('button', { className: 'dmb-button', type: 'button', disabled: !additional || overLimit,
                        onClick: () => changeSelection(new Set([...selectedRef.current, ...eligible.map(model => model.id)])) },
                        t('selectFiltered'), ' (', eligible.length, ')'),
                      h('button', { className: 'dmb-button', type: 'button', disabled: !filteredSelected,
                        onClick: () => { const next = new Set(selectedRef.current); filtered.forEach(model => next.delete(model.id)); changeSelection(next); } }, t('clearFiltered')),
                      h('button', { className: 'dmb-button', type: 'button', disabled: !selected.size,
                        onClick: () => changeSelection(new Set()) }, t('clearAll'))),
                    overLimit && h('p', { className: 'dmb-note' }, t('tooMany')),
                    modelList.truncated && h('div', { className: 'dmb-alert', role: 'status' }, t('truncated')),
                    removed > 0 && h('div', { className: 'dmb-alert', role: 'status' }, t('removed'), ': ', removed),
                    h('div', { className: 'dmb-table-scroll' },
                      h('table', { className: 'dmb-table' },
                        h('caption', { className: 'dmb-sr' }, t('providerStep')),
                        h('thead', null, h('tr', null,
                          h('th', { className: 'dmb-cell-check', scope: 'col' }, h('span', { className: 'dmb-sr' }, t('selected'))),
                          ['model', 'context', 'input', 'reasoning'].map(key => h('th', { key, scope: 'col' }, t(key))))),
                        h('tbody', null, pageModels.length ? pageModels.map(model =>
                          h('tr', { key: model.id, className: selected.has(model.id) ? 'dmb-selected' : undefined },
                            h('td', { className: 'dmb-cell-check' }, h('input', { type: 'checkbox', className: 'dmb-checkbox',
                              'aria-label': t('selectModel') + ': ' + (model.name || model.id) + ' (' + model.id + ')',
                              checked: selected.has(model.id), disabled: Boolean(model.error) || (!selected.has(model.id) && selected.size >= maxTargets),
                              onChange: event => { const next = new Set(selectedRef.current); if (event.target.checked) next.add(model.id); else next.delete(model.id); changeSelection(next); } })),
                            h('td', null, h('div', { className: 'dmb-model-name' }, model.name || model.id),
                              h('div', { className: 'dmb-model-id' }, model.id),
                              h('span', { className: 'dmb-tag' }, t(model.source === 'catalog' ? 'catalog' : 'explicit')),
                              model.error && h('div', { className: 'dmb-error-text' }, String(model.error))),
                            h('td', null, model.contextWindow == null ? t('inherited') : Number(model.contextWindow).toLocaleString()),
                            h('td', null, model.input == null ? t('inherited') : model.input.join(' / ') || t('none')),
                            h('td', null, reasoningText(model)))) :
                          h('tr', null, h('td', { colSpan: 5, className: 'dmb-empty' }, t(models.length ? 'noMatches' : 'noModels')))))),
                    h('div', { className: 'dmb-pagination' },
                      h('span', { className: 'dmb-note' }, t('showing'), ' ', filtered.length ? currentPage * PAGE_SIZE + 1 : 0,
                        '–', Math.min((currentPage + 1) * PAGE_SIZE, filtered.length), ' / ', filtered.length),
                      h('div', { className: 'dmb-row' },
                        h('button', { className: 'dmb-button', type: 'button', disabled: currentPage === 0, onClick: () => setPage(currentPage - 1) }, t('previous')),
                        h('span', null, t('page'), ' ', currentPage + 1, ' / ', totalPages),
                        h('button', { className: 'dmb-button', type: 'button', disabled: currentPage >= totalPages - 1, onClick: () => setPage(currentPage + 1) }, t('next'))))))),

              h('section', { className: 'dmb-card' }, heading('2', 'fieldsStep'),
                h('p', { className: 'dmb-note' }, t('keepNote')),
                h('fieldset', { className: 'dmb-controls', disabled },
                  h('div', { className: 'dmb-edit-block' },
                    checkbox(uid + '-context-enabled', draft.contextEnabled, value => updateDraft({ contextEnabled: value }), t('changeContext')),
                    draft.contextEnabled && h('div', { className: 'dmb-edit-content dmb-field' },
                      h('label', { className: 'dmb-label', htmlFor: uid + '-context' }, t('contextValue')),
                      h('input', { className: 'dmb-control dmb-short', type: 'text', id: uid + '-context', value: draft.contextValue,
                        placeholder: '128K / 1M', autoComplete: 'off', 'aria-describedby': uid + '-context-hint',
                        onChange: event => updateDraft({ contextValue: event.target.value }) }),
                      h('p', { className: 'dmb-note', id: uid + '-context-hint' }, t('contextHint')))),
                  h('div', { className: 'dmb-edit-block' },
                    checkbox(uid + '-input-enabled', draft.inputEnabled, value => updateDraft({ inputEnabled: value }), t('changeInput')),
                    draft.inputEnabled && h('div', { className: 'dmb-edit-content' },
                      h('div', { className: 'dmb-row' },
                        checkbox(uid + '-text', draft.text, value => updateDraft({ text: value }), t('textInput')),
                        checkbox(uid + '-image', draft.image, value => updateDraft({ image: value }), t('imageInput'))),
                      h('p', { className: 'dmb-note' }, t('inputHint')))),
                  h('div', { className: 'dmb-edit-block' },
                    h('div', { className: 'dmb-field' },
                      h('label', { className: 'dmb-label', htmlFor: uid + '-reasoning' }, t('reasoningMode')),
                      h('select', { className: 'dmb-control dmb-select dmb-short', id: uid + '-reasoning', value: draft.reasoning,
                        onChange: event => updateDraft({ reasoning: event.target.value }) },
                        ['keep', 'hide', 'replace', 'append'].map(mode => h('option', { key: mode, value: mode }, t(mode))))),
                    h('p', { className: 'dmb-note' }, t('hideNote')),
                    (draft.reasoning === 'replace' || draft.reasoning === 'append') && h('div', { className: 'dmb-edit-content' },
                      h('p', { className: 'dmb-note' }, t(draft.reasoning === 'replace' ? 'replaceNote' : 'appendNote')),
                      fixedLevels && h('p', { className: 'dmb-note' }, t('fixedLevels')),
                       h('div', { className: 'dmb-efforts' },
                        h('span', { className: 'dmb-effort-head' }, t('effort')),
                        h('span', { className: 'dmb-effort-head' }, t('wire')),
                        EFFORTS.map(id => h(React.Fragment, { key: id },
                          checkbox(uid + '-effort-' + id, draft.efforts[id].checked, checked => updateEffort(id, { checked }), id,
                             { disabled: fixedLevels && !FIXED_LEVELS.includes(id) && !draft.efforts[id].checked }),
                          h('div', { className: 'dmb-field' },
                            h('label', { className: 'dmb-sr', htmlFor: uid + '-wire-' + id }, id, ' · ', t('wire')),
                            h('input', { className: 'dmb-control', type: 'text', id: uid + '-wire-' + id,
                              value: draft.efforts[id].wire, disabled: !draft.efforts[id].checked,
                               readOnly: fixedLevels && (draft.efforts[id].wire === id || !FIXED_LEVELS.includes(id)),
                              autoComplete: 'off', placeholder: t(id === 'off' ? 'offPlaceholder' : 'wirePlaceholder'),
                              'aria-describedby': uid + '-wire-hint',
                              onChange: event => updateEffort(id, { wire: event.target.value }) }))))),
                      h('p', { className: 'dmb-note', id: uid + '-wire-hint' }, t('offHint')))))),

              h('section', { className: 'dmb-card', 'aria-busy': busy === 'preview' || busy === 'apply' }, heading('3', 'previewStep'),
                h('p', { className: 'dmb-note' }, t('previewNote')),
                needsReload && h('div', { className: 'dmb-alert' }, t('reloadRequired')),
                issue && !preview && h('p', { className: 'dmb-note' }, t(issue)),
                h('button', { className: 'dmb-button dmb-primary', type: 'button', disabled: !canPreview,
                  onClick: makePreview }, t(busy === 'preview' ? 'previewing' : preview ? 'previewAgain' : 'preview')),
                preview && h('div', null,
                  h('div', { className: 'dmb-stats', role: 'status' }, stat('selected', preview.selected),
                    stat('changed', preview.changed), stat('unchanged', preview.selected - preview.changed)),
                  h('p', { className: 'dmb-note' }, t('expires'), ': ', new Date(preview.expiresAt).toLocaleString()),
                  expired && h('div', { className: 'dmb-alert', role: 'status' }, t('expired')),
                  (preview.warnings || []).map((warning, index) => h('div', { key: index, className: 'dmb-alert' }, String(warning))),
                  preview.changed === 0 && h('div', { className: 'dmb-alert dmb-success', role: 'status' }, t('noChange')),
                  preview.changes.map((change, index) => h('details', { key: change.id, className: 'dmb-diff', open: index < 3 },
                    h('summary', null, h('strong', null, change.name || change.id), ' · ', change.id, ' (', change.fields.length, ')'),
                    h('div', { className: 'dmb-diff-content' },
                      h('div', { className: 'dmb-table-scroll' }, h('table', { className: 'dmb-table dmb-diff-table' },
                        h('caption', { className: 'dmb-sr' }, change.id),
                        h('thead', null, h('tr', null, ['field', 'before', 'after'].map(key => h('th', { key, scope: 'col' }, t(key))))),
                        h('tbody', null, change.fields.map(field => h('tr', { key: field.field },
                          h('td', null, fieldName(field.field)),
                          h('td', null, h('pre', { className: 'dmb-json' }, json(field.before))),
                          h('td', null, h('pre', { className: 'dmb-json' }, json(field.after))))))))))),
                  h('div', { className: 'dmb-footer' },
                    h('button', { className: 'dmb-button dmb-primary', type: 'button',
                      disabled: disabled || !previewValid || preview.changed <= 0, onClick: savePreview },
                      busy === 'apply' ? t('saving') : t('savePrefix') + ' ' + preview.changed + ' ' + t('saveSuffix')),
                    h('p', { className: 'dmb-note' }, t('saveNote'))))),
              h('p', { className: 'dmb-note dmb-footer' }, t('snapshotNote'))));
        }

        function ModelsBatchSection(props) {
          const allowed = props.useRemoteAccess('settings/mutate');
          const popupId = 'dmb-popup-' + React.useId().replace(/:/g, '');
          const [opened, setOpened] = React.useState(false);
          const [saving, setSaving] = React.useState(false);
          const [popupError, setPopupError] = React.useState('');
          const trigger = React.useRef(null);
          const dialog = React.useRef(null);
          const pending = React.useRef('');
          const present = React.useRef(false);
          const reportActivity = React.useCallback(action => {
            pending.current = action; // Synchronous guard, including before the next render.
            if (present.current) setSaving(action === 'apply');
          }, []);

          React.useEffect(() => {
            present.current = true;
            return () => { present.current = false; };
          }, []);

          React.useEffect(() => {
            if (!opened) return undefined;
            const node = dialog.current;
            try {
              if (!node || typeof node.showModal !== 'function') throw new Error('Dialog unavailable');
              if (!node.open) node.showModal(); // Native top layer, focus trap and inert background.
            } catch {
              setPopupError(props.t('popupUnavailable'));
              setOpened(false);
              return undefined;
            }
            return () => { if (node.open) node.close(); };
          }, [opened]);

          function closePopup() {
            if (pending.current === 'apply') return;
            if (dialog.current && dialog.current.open) dialog.current.close();
            setOpened(false);
          }

          function onClosed(event) {
            // Ignore a queued close event if this native dialog has already reopened.
            if (event.currentTarget.open || !present.current) return;
            pending.current = '';
            setSaving(false);
            setOpened(false);
            if (trigger.current && trigger.current.isConnected) trigger.current.focus();
          }

          if (!props.configured || !props.providerId) return null;
          const cannotOpen = !allowed || props.disabled || props.dirty;
          const entryHint = props.t(!allowed ? 'denied' : props.dirty ? 'nativeDraftHint' : props.disabled ? 'pendingNativeHint' : 'integratedHint');
          return h('div', { className: 'dmb-integrated' },
            h('style', null, css),
            h('button', { type: 'button', ref: trigger, className: 'dmb-toolbar-button',
              // Stay focusable so keyboard and screen-reader users can discover why opening is blocked.
              'aria-haspopup': 'dialog', 'aria-controls': popupId, 'aria-disabled': Boolean(cannotOpen),
              'aria-describedby': popupId + '-reason', title: entryHint,
              'aria-label': props.t('openBatch') + ' · ' + (props.displayName || props.providerId),
              onClick: () => { if (!cannotOpen) { setPopupError(''); setOpened(true); } } }, props.t('openBatch')),
            h('span', { id: popupId + '-reason', className: 'dmb-sr' }, entryHint),
            popupError && h('p', { role: 'alert', className: 'dmb-error-text' }, popupError),
            h('dialog', { ref: dialog, id: popupId, className: 'dmb-dialog',
              'aria-modal': true, 'aria-labelledby': popupId + '-title',
              onClose: onClosed,
              onCancel: event => { event.preventDefault(); event.stopPropagation(); closePopup(); },
              onKeyDownCapture: event => {
                if (event.key === 'Escape') {
                  event.preventDefault(); event.stopPropagation(); closePopup();
                }
              } },
              h('header', { className: 'dmb-dialog-head' },
                h('h2', { id: popupId + '-title', className: 'dmb-dialog-heading' }, props.t('title')),
                h('button', { type: 'button', className: 'dmb-button', disabled: saving,
                  onClick: closePopup, 'aria-label': props.t('closePopup') }, props.t('closePopup'))),
              saving && h('p', { className: 'dmb-dialog-status', role: 'status' }, props.t('popupSaving')),
              h('div', { className: 'dmb-dialog-body' },
                h('p', { className: 'dmb-note' }, props.t('popupHint')),
                opened && h(ModelBatchEditor, { key: props.providerId,
                  providerId: props.providerId, displayName: props.displayName, onSaved: props.onSaved,
                  t: props.t, useRemoteAccess: props.useRemoteAccess, onBusyChange: reportActivity }))));
        }

        ctx.effect(() => ctx.slots.inject('model-batch.catalog-actions', () => ctx.slots.register({
          name: 'model-batch.catalog-actions', id: 'model-batch-provider-popup', order: 10, locale: NS,
          label: () => ctx.locale.bind(NS)('openBatch'),
        }, ModelsBatchSection)));
      },
    };
  },
});
