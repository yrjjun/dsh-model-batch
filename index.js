import { ModelBatchService } from './service.js';
import { BatchError, EFFORT_IDS } from './core.js';

export const inject = ['settings', 'configEditor', 'llm', 'connection', 'webServer', 'tools', 'sandboxPolicy'];
export const RPC_CHANNEL = '/model-batch';
export const RPC_ENDPOINT = 'config';

export const toolParameters = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['providers', 'list', 'preview', 'apply'], description: 'providers 列出供应商；list 读取模型和 revision；preview 生成只读差异预览；apply 保存预览。' },
    provider: { type: 'string', description: 'list/preview 使用 providers 返回的精确供应商 ID。' },
    search: { type: 'string', description: '仅用于 list，按模型名称或 ID 筛选，最多 200 字符。' },
    offset: { type: 'integer', description: '仅用于 list，从此偏移量读取；后续页使用返回的 nextOffset。' },
    limit: { type: 'integer', description: '仅用于 list，返回 1–2000 条模型，工具默认 100 条。' },
    models: { type: 'array', items: { type: 'string' }, description: 'preview 必填，1–500 个精确模型 ID，仅修改这些模型。' },
    revision: { type: 'integer', description: 'preview 必填，list 返回的配置版本。配置变化时必须重新读取。' },
    patch: {
      type: 'object', additionalProperties: false,
      properties: {
        contextWindow: { oneOf: [{ type: 'integer' }, { type: 'string' }], description: '正整数 token 数，或 128K / 1M（K=1024，M=1048576）。省略则保留。' },
        input: { type: 'array', items: { type: 'string', enum: ['text', 'image'] }, description: '新的非空输入类型组合；省略则保留。' },
        reasoning: {
          type: 'object', additionalProperties: false, required: ['mode'],
          properties: {
            mode: { type: 'string', enum: ['hide', 'replace', 'append'], description: 'hide 隐藏强度选项；replace 用完整档位表替换；append 仅增补缺少的档位，保留已有请求值。' },
            efforts: {
              type: 'object', additionalProperties: false,
              properties: Object.fromEntries(EFFORT_IDS.map(id => [id, id === 'off' ? { oneOf: [{ type: 'string' }, { type: 'null' }] } : { type: 'string' }])),
              description: 'replace/append 必填，至少一档。值为接口实际接受的请求值；off:null 表示不发送该字段，其余值非空。hide 时省略。',
            },
          },
        },
      },
      description: 'preview 必填，仅列要改的字段；未列字段保持原样。',
    },
    planId: { type: 'string', description: 'apply 必填，preview 返回的计划 ID；15 分钟有效，重载插件后失效。' },
  },
  required: ['action'], additionalProperties: false,
};

function failure(error) {
  if (error instanceof BatchError) return { code: error.code, message: error.message, details: {} };
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return { code: 'model-batch/cancelled', message: '操作已取消，请重新读取核对当前配置。', details: {} };
  // Do not reflect arbitrary adapter exceptions: they can contain headers or credentials.
  return { code: 'model-batch/internal', message: '无法完成模型配置操作。请刷新列表并检查供应商状态。', details: {} };
}

export function createTool(service, ctx) {
  return {
    name: 'model_batch_config',
    deferLoading: true,
    description: '列出模型、预览并批量保存所选模型的上下文、输入类型和思考强度选项。先 list，再 preview，最后 apply 计划 ID。apply 修改整个配置档案中这些模型的共享设置，须 Full access；不提升模型实际能力，隐藏选项也不保证关闭上游思考。',
    parameters: toolParameters,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render(_args, value) { return [{ type: 'text', text: JSON.stringify(value, null, 2) }]; },
    },
    isConcurrencySafe(args) { return args?.action !== 'apply'; },
    async execute(args, exec) {
      try {
        const authorizeWrite = () => {
          if (!exec.agent?.session || ctx.sandboxPolicy.resolve({ session: exec.agent.session }).mode !== 'danger-full-access') {
            throw new BatchError('access-denied', '修改共享模型配置需要当前会话的 Full access；本插件不会请求升级权限或绕过审批。');
          }
        };
        if (args?.action === 'apply') authorizeWrite();
        const request = args?.action === 'list' ? { ...args, limit: args.limit ?? 100 } : args;
        return await service.dispatch(request, { actor: `agent:${exec.agent?.id ?? 'unbound'}`, signal: exec.signal, authorizeWrite });
      } catch (error) {
        const safe = failure(error);
        throw new BatchError(safe.code.slice('model-batch/'.length), safe.message);
      }
    },
    presentCall(args) {
      return { card: 'generic', title: args?.action === 'apply' ? '保存模型批量配置' : '检查模型批量配置', kind: args?.action === 'apply' ? 'edit' : 'read' };
    },
  };
}

export function apply(ctx) {
  const service = new ModelBatchService(ctx);
  ctx.effect(() => ctx.connection.rpc.handle(RPC_CHANNEL, async (endpoint, request, signal, peer) => {
    if (endpoint !== RPC_ENDPOINT) return { ok: false, error: { code: 'model-batch/not-found', message: '未知模型配置接口。', details: {} } };
    // Authenticated owner only: session guests and shared-session agents cannot mutate global settings.
    if (peer?.principal?.kind !== 'owner' || peer.signal.aborted) {
      return { ok: false, error: { code: 'model-batch/access-denied', message: '只有当前 DSH 的已认证所有者可访问模型配置。', details: {} } };
    }
    try {
      const combined = AbortSignal.any([signal, peer.signal]);
      return { ok: true, value: await service.dispatch(request, { actor: `owner:${peer.id}`, signal: combined }) };
    } catch (error) { return { ok: false, error: failure(error) }; }
  }));
  ctx.effect(() => ctx.tools.register(createTool(service, ctx)));
  ctx.effect(() => () => service.dispose());
}
