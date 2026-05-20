# Expert API

基于 Fastify 的 HTTP 服务，业务路径统一为 `/api/v1/*`。当前项目默认端口为 `14000`，本地开发通常访问 `http://127.0.0.1:14000`。

## 运行环境

- 推荐使用 `Node.js 20.x` 或 `22.x` LTS
- 不建议直接使用过新的非 LTS 版本（例如 `26.x`）运行 API / worker
- API 启动时会初始化 PostgreSQL、Redis、Qdrant、对象存储客户端

### Qdrant 兼容性说明

当前项目依赖 `@qdrant/js-client-rest`。在部分较新的 Node 内置 `fetch/undici` 组合下，调用 Qdrant REST 接口时可能出现以下报错：

```text
TypeError: fetch failed
InvalidArgumentError: invalid onError method
```

这类报错通常是运行时兼容性问题，不一定代表 Qdrant 服务本身不可达。遇到这类问题时，建议按以下顺序排查：

1. 优先切换到 `Node.js 20.x` 或 `22.x` LTS
2. 确认实际运行的环境变量 `QDRANT_URL` 正确
3. 重新安装依赖并重启进程管理器，避免旧构建产物仍在运行

`QDRANT_URL` 的常见写法：

- 应用运行在宿主机：`http://127.0.0.1:16333`
- 应用运行在 Docker 网络内：`http://qdrant:6333`

## 通用约定

### 请求头

| 头名称 | 说明 |
|------|------|
| `Authorization` | 需认证的接口：`Bearer <accessToken>` |
| `x-tenant-id` | 需认证的接口必须提供；且必须与 JWT 中的 `tenantId` 一致 |
| `x-request-id` | 可选；未传时服务端生成 UUID，并通过响应头 `x-request-id` 回传 |
| `Content-Type` | JSON 接口使用 `application/json`；文档上传使用 `multipart/form-data` |
| `Last-Event-ID` | 仅 `GET /api/v1/chat/tasks/:id/events` 可选；用于 SSE 断线续传 |

### 响应

- 成功时状态码以各路由说明为准
- 常规错误体通常为：`{ "message": string }`
- 治理类限制错误为：`{ "code": string, "message": string }`
- 未捕获异常统一返回：`500 { "message": "Internal server error" }`

### 认证与租户

- `register / login / refresh / logout / admin/activate` 不要求 `x-tenant-id`
- 其余 `/api/v1/*` 业务接口必须同时提供：
  - `Authorization: Bearer <accessToken>`
  - `x-tenant-id: <tenantId>`

### 令牌返回结构

注册、登录、刷新成功时返回：

```json
{
  "accessToken": "<JWT>",
  "refreshToken": "<JWT>",
  "expiresInSeconds": 900
}
```

### 权限

| 权限 | 用途 |
|------|------|
| `chat:ask` | 聊天会话、消息、流式问答、异步 chat task |
| `kb:read` | 知识库列表/详情、文档列表、文档状态、任务列表 |
| `kb:create` | 创建个人/租户知识库 |
| `kb:update` | 更新知识库 |
| `kb:delete` | 归档知识库 |
| `doc:upload` | multipart 上传、直传、分片上传 |
| `doc:delete` | 删除文档 |
| `doc:reindex` | 重新索引文档 |
| `kb:publish_official` | 创建官方知识库 |
| `role:grant` | 授予角色 |
| `system:ops` | 查看进程内运维指标 |

### 限流与并发

- 注册、登录、管理员激活：按客户端 IP 限流
- 大多数已认证业务接口：按 `tenantId + userId + route` 做令牌桶限流
- `/api/v1/chat/stream` 额外有：
  - 模型级请求频率限制
  - 租户级并发流数量限制
  - 超时后返回 SSE `error` 事件，`code` 可能为 `STREAM_TIMEOUT`

## 路由总览

### 健康检查

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET | `/health` | 否 | 返回 `{ "status": "ok", "service": "api" }` |

### 认证

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| POST | `/api/v1/auth/register` | 否 | Body：`email`、`password`、`name` 必填；201 返回令牌对 |
| POST | `/api/v1/auth/login` | 否 | Body：`email`、`password` 必填；200 返回令牌对 |
| POST | `/api/v1/auth/refresh` | 否 | Body：`refreshToken` 必填；200 返回新令牌对 |
| POST | `/api/v1/auth/admin/activate` | 否 | Body：`token`、`newPassword` 必填，`name` 可选；200 返回 `{ message, userId, tenantId, email }` |
| POST | `/api/v1/auth/logout` | 否 | Body：`refreshToken` 必填；204 |

### 模型元数据

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| GET | `/api/v1/models/llm` | 已认证 | 200 → `{ "models": [{ "id": string, "isDefault": boolean }] }`；只返回当前已配置 API Key 的模型 |
| GET | `/api/v1/models/embedding` | 已认证 | 200 → `{ "provider": string, "model": string }` |

### 运维

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| GET | `/api/v1/ops/metrics` | `system:ops` | 200 → `{ counters, gauges, derived: { cache: { localHitRate, remoteHitRate, fallbackLoadRate }}}` |

### 对话会话与消息

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/chat/sessions` | `chat:ask` | Body 可选：`title`、`knowledgeBaseIds`；201 返回会话对象 |
| GET | `/api/v1/chat/sessions` | `chat:ask` | 200 返回当前用户会话列表 |
| GET | `/api/v1/chat/sessions/:id/messages` | `chat:ask` | 200 返回会话消息列表 |

### 异步 Chat Tasks

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/chat/tasks` | `chat:ask` | Body：`sessionId`、`question` 必填；可选 `knowledgeBaseIds`、`llmModel`、`queryRewrite`；202 → `{ "taskId": string, "status": string }` |
| POST | `/api/v1/chat/tasks/:id/cancel` | `chat:ask` | 200 → `{ "taskId": string, "status": string }` |
| GET | `/api/v1/chat/tasks/:id/events` | `chat:ask` | SSE 事件订阅；支持 `Last-Event-ID` 续传；终止事件包括 `stop`、`error`、`cancelled` |

`GET /api/v1/chat/tasks/:id/events` 的特性：

- 响应头为 `Content-Type: text/event-stream; charset=utf-8`
- 首次订阅时会先补发数据库里已经落库的历史事件
- 之后继续从 Redis 事件流追增量事件
- 空闲时会发送 `: keep-alive`
- 如果收到了终止事件，连接会主动结束

常见事件类型包括：

- `queued`
- `started`
- `retrieval`
- `token`
- `citation`
- `stop`
- `error`
- `cancel_requested`
- `cancelled`

### 直接流式问答

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/chat/stream` | `chat:ask` | Body：`sessionId`、`question` 必填；可选 `knowledgeBaseIds`、`llmModel`、`queryRewrite`；SSE 输出 |

`POST /api/v1/chat/stream` 的 SSE 特性：

- 响应头为 `Content-Type: text/event-stream; charset=utf-8`
- 过程中会发送心跳帧 `: keep-alive`
- 超时或失败会发送 `event: error`

典型事件包括：

- `message_start` → `{ messageId, sessionId }`
- `retrieval` → `{ documents }`
- `token` → `{ text }`
- `citation` → `{ documents }`
- `message_end` → `{ messageId, finishReason }`
- `error` → `{ code, message }`

### 知识库

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/knowledge-bases` | `kb:create` | Body：`name`、`visibility` 必填；可选 `description`、`defaultChunkStrategy`、`defaultChunkConfig`；201 |
| GET | `/api/v1/knowledge-bases` | `kb:read` | 200 → `{ "items": [...] }`；合并官方共享、租户共享、当前用户私有知识库并排序 |
| GET | `/api/v1/knowledge-bases/:id` | `kb:read` | 200 返回知识库详情；不存在或不可见时返回 404 |
| PATCH | `/api/v1/knowledge-bases/:id` | `kb:update` | Body 字段全可选：`name`、`description`、`visibility`、`defaultChunkStrategy`、`defaultChunkConfig`；200 |
| DELETE | `/api/v1/knowledge-bases/:id` | `kb:delete` | 204，归档知识库 |

### 文档与入库

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/knowledge-bases/:id/documents` | `doc:upload` | `multipart/form-data`；取第一个文件；202 → `{ document, job }` |
| GET | `/api/v1/knowledge-bases/:id/documents` | `kb:read` | Query：`limit`、`offset` 可选；200 返回文档列表 |
| GET | `/api/v1/documents/:id` | `kb:read` | 200 返回文档状态详情 |
| GET | `/api/v1/documents/:id/jobs` | `kb:read` | 200 → `{ "items": [...] }` |
| DELETE | `/api/v1/documents/:id` | `doc:delete` | 204 |
| POST | `/api/v1/documents/:id/reindex` | `doc:reindex` | 202 返回重建索引任务对象 |

### 直传与分片上传

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/uploads/initiate` | `doc:upload` | Body：`knowledgeBaseId`、`fileName`、`fileSizeBytes` 必填；`contentType` 可选；200 返回直传会话信息 |
| POST | `/api/v1/uploads/complete` | `doc:upload` | Body：`uploadSessionId` 必填；`etag`、`fileSizeBytes` 可选；202 → `{ document, job }` |
| POST | `/api/v1/uploads/multipart/initiate` | `doc:upload` | Body 同上；200 返回分片上传会话信息 |
| POST | `/api/v1/uploads/multipart/parts` | `doc:upload` | Body：`uploadSessionId`、`partNumbers` 必填；200 返回各分片上传 URL |
| POST | `/api/v1/uploads/multipart/complete` | `doc:upload` | Body：`uploadSessionId`、`parts` 必填；可选 `fileSizeBytes`、`etag`；202 → `{ document, job }` |
| POST | `/api/v1/uploads/multipart/abort` | `doc:upload` | Body：`uploadSessionId` 必填；204 |

说明：

- 预签名默认有效期约 15 分钟
- `multipart/complete` 中的 `parts` 会过滤掉缺失 `partNumber` 或 `etag` 的项

### 管理接口

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| POST | `/api/v1/admin/users/:id/roles` | `role:grant` | Body：`role` 必填，枚举值为 `User`、`Admin`、`Expert`、`Ops`；204 |
| POST | `/api/v1/admin/official-knowledge-bases` | `kb:publish_official` | Body：`name` 必填；可选 `description`、`defaultChunkStrategy`、`defaultChunkConfig`；201 |

## 常见错误

### 400

- 缺少必填字段
- 路由参数为空
- 上传请求里缺少文件

### 401 / 403

- `Authorization` 缺失或无效
- `x-tenant-id` 缺失
- JWT 中租户与请求头租户不一致
- 权限不足

### 404

- 会话、知识库、文档不存在
- 私有知识库对当前用户不可见

### 409

- 业务冲突，如上传会话状态不合法、文件类型不支持、资源状态不允许

### 429

- 触发登录/IP 限流
- 触发已认证接口频率限制
- 触发模型请求频率限制
- 触发租户并发流限制

## 本地运行

在 monorepo 根目录配置 `.env`（参考仓库根目录 `.env.example`），确保 `DATABASE_URL`、`REDIS_URL`、`QDRANT_URL`、`JWT_SECRET` 等配置正确。

如果你使用仓库自带的 `infra/docker/docker-compose.yml` 启动依赖，宿主机本地常见配置如下：

```env
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/expert
REDIS_URL=redis://127.0.0.1:16379
QDRANT_URL=http://127.0.0.1:16333
OBJECT_STORAGE_ENDPOINT=127.0.0.1
OBJECT_STORAGE_PORT=19000
```

通常从仓库根目录启动：

```bash
pnpm --filter @expert/api start
```

开发模式：

```bash
pnpm --filter @expert/api dev
```

## 实现参考

- 路由定义：[`src/app.ts`](/Users/memo/agent/expert/apps/api/src/app.ts:1)
- 认证处理：[`src/auth-handlers.ts`](/Users/memo/agent/expert/apps/api/src/auth-handlers.ts:1)
- 聊天处理：[`src/chat-handlers.ts`](/Users/memo/agent/expert/apps/api/src/chat-handlers.ts:1)
- 文档处理：[`src/document-handlers.ts`](/Users/memo/agent/expert/apps/api/src/document-handlers.ts:1)
- 知识库处理：[`src/knowledge-base-handlers.ts`](/Users/memo/agent/expert/apps/api/src/knowledge-base-handlers.ts:1)
