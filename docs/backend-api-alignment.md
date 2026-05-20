# IMA Web Frontend Backend API Alignment

This document summarizes the backend API surface the current frontend actually depends on, the mismatches already observed in integration, and the recommended target contract to simplify the frontend.

## 1. Current frontend dependency map

### Authentication

- `POST /auth/login`
  - Frontend entry: `/api/v1/auth/login`
  - Request body:
    ```json
    {
      "email": "user@example.com",
      "password": "secret"
    }
    ```
  - Frontend assumption:
    Response contains token data in one of these shapes:
    `access_token` / `refresh_token` / `expires_in`
    or `accessToken` / `refreshToken` / `expiresInSeconds`
    or nested `tokens.*`
  - Frontend also reads:
    `user.nickname`, `user.email`, `organization`, tenant id from top-level/user/organization/JWT payload

- `POST /auth/register`
  - Frontend entry: `/api/v1/auth/register`
  - Request body:
    ```json
    {
      "email": "user@example.com",
      "password": "secret",
      "name": "display-name"
    }
    ```
  - Same token shape assumptions as login

- `POST /auth/logout`
  - Frontend entry: `/api/v1/auth/logout`
  - Request body sent upstream:
    ```json
    {
      "refreshToken": "<cookie refresh token>"
    }
    ```
  - Frontend clears local cookies even if upstream logout fails

- `POST /auth/refresh`
  - Current frontend local route exists at `/api/v1/auth/refresh`
  - Current implementation returns:
    `501 refresh not supported by backend`
  - Conclusion:
    frontend cannot rely on refresh today; access token expiry must be handled as re-login

### Chat

- `GET /chat/sessions`
- `GET /chat/conversations`
- `GET /conversations`
  - Frontend entry: `/api/v1/chat/sessions`
  - Frontend currently probes these 3 candidates in order because backend naming is not stable
  - Frontend accepts session id in any of:
    `id`, `sessionId`, `conversationId`

- `POST /chat/sessions`
- `POST /chat/conversations`
- `POST /conversations`
  - Frontend entry: `/api/v1/chat/sessions`
  - Request body sent upstream:
    ```json
    {
      "title": "optional",
      "knowledgeBaseIds": ["..."],
      "knowledge_base_ids": ["..."]
    }
    ```
  - Frontend currently sends both camelCase and snake_case KB fields to maximize compatibility

- `GET /chat/sessions/:id/messages`
  - Frontend entry: `/api/v1/chat/sessions/:id/messages`
  - Current frontend only calls this path, no fallback candidates here
  - Frontend accepts message fields from:
    `id|messageId`, `content|text`, `sender_type|role|sender`, `created_at|createdAt`

- `POST /chat/tasks`
  - Frontend entry: `/api/v1/chat/tasks`
  - Current request body sent upstream is intentionally redundant:
    ```json
    {
      "sessionId": "session-id",
      "conversationId": "session-id",
      "question": "user input",
      "message": "user input",
      "content": "user input",
      "knowledgeBaseIds": ["kb-id"],
      "knowledge_base_ids": ["kb-id"],
      "llmModel": "model-id",
      "llm_model": "model-id",
      "queryRewrite": true,
      "query_rewrite": true
    }
    ```
  - Reason:
    backend task endpoint appears less tolerant than stream endpoint

- `GET /chat/tasks/:id/events`
  - Frontend entry: `/api/v1/chat/tasks/:id/events`
  - Expected upstream response:
    `text/event-stream`

- `POST /chat/tasks/:id/cancel`
  - Frontend entry: `/api/v1/chat/tasks/:id/cancel`

- `POST /chat/stream`
- `POST /chat/completions/stream`
- `POST /chat/completions`
- `POST /chat/sessions/:id/messages`
- `POST /chat/conversations/:id/messages`
- `POST /conversations/:id/messages`
  - Frontend entry: `/api/v1/chat/stream`
  - Frontend probes these candidates in order because backend chat generation entry is not stable
  - Payload also uses the redundant form shown above

- `GET /models/llm`
  - Frontend entry: `/api/v1/models/llm`
  - Frontend expects either:
    - `{ models: [...] }`
    - `{ items: [...] }`
    - `{ data: { models|items: [...] } }`
    - plain array

### Knowledge bases and documents

- `GET /knowledge-bases`
- `POST /knowledge-bases`
  - Frontend entry: `/api/v1/knowledge-bases`
  - Create body:
    ```json
    {
      "name": "kb name",
      "visibility": "private|tenant_public",
      "description": "optional",
      "defaultChunkStrategy": "optional",
      "defaultChunkConfig": {}
    }
    ```
  - Frontend also accepts read fields:
    `visibility|scope`, `organization_id|tenantId`, `created_at|createdAt`, `updated_at|updatedAt`

- `GET /knowledge-bases/:id`
- `PATCH /knowledge-bases/:id`
- `DELETE /knowledge-bases/:id`
  - Frontend entry: `/api/v1/knowledge-bases/:id`
  - Patch body may include:
    `name`, `description`, `visibility`, `defaultChunkStrategy`, `defaultChunkConfig`

- `GET /knowledge-bases/:id/documents`
- `POST /knowledge-bases/:id/documents`
  - Frontend entry: `/api/v1/knowledge-bases/:id/documents`
  - Upload body is multipart form-data

- `GET /documents/:id`
- `DELETE /documents/:id`
  - Frontend entry: `/api/v1/documents/:id`

- `POST /documents/:id/reindex`
  - Frontend entry: `/api/v1/documents/:id/reindex`

- `POST /uploads/initiate`
- `POST /uploads/complete`
- `POST /uploads/multipart/initiate`
- `POST /uploads/multipart/parts`
- `POST /uploads/multipart/complete`
- `POST /uploads/multipart/abort`
  - Frontend entries: `/api/v1/uploads/*`
  - Frontend request fields currently assumed:
    - initiate:
      `knowledgeBaseId`, `fileName`, `fileSizeBytes`, `contentType`
    - complete:
      `uploadSessionId`, optional `etag`, optional `fileSizeBytes`
    - multipart parts:
      `uploadSessionId`, `partNumbers`
    - multipart complete:
      `uploadSessionId`, `parts[{ partNumber, etag }]`, optional `fileSizeBytes`, optional `etag`
    - multipart abort:
      `uploadSessionId`

### Admin / authorization

- `POST /admin/users/:id/roles`
  - Frontend entry: `/api/v1/admin/users/:id/roles`
  - Request body:
    ```json
    {
      "role": "User|Admin|Expert|Ops"
    }
    ```

- `POST /admin/official-knowledge-bases`
  - Frontend entry: `/api/v1/admin/official-knowledge-bases`
  - Request body:
    ```json
    {
      "name": "kb name",
      "description": "optional",
      "defaultChunkStrategy": "optional",
      "defaultChunkConfig": {}
    }
    ```

## 2. Mismatches already observed

### A. Authentication / session

- Backend currently does not provide a usable refresh flow for this frontend integration.
- Frontend login still stores `refresh_token`, but current local `/api/v1/auth/refresh` returns `501`.
- Access token observed TTL is `900s` (15 minutes).
- Result:
  users effectively need to re-login after access token expiry.

- Token expiry handling from backend is not stable.
- Expected:
  expired token should return `401`.
- Observed:
  some admin endpoints returned `500` with message:
  `Unexpected authentication error`
- Frontend has already added pre-checks locally to avoid sending clearly expired JWTs downstream, but backend should still normalize this to `401`.

### B. Chat API naming and payload contract

- Session list / create endpoint is not stable:
  frontend has to probe `/chat/sessions`, `/chat/conversations`, `/conversations`.

- Chat generation endpoint is not stable:
  frontend has to probe `/chat/stream`, `/chat/completions/stream`, `/chat/completions`, and several message-post paths.

- Task creation endpoint is fragile:
  `POST /chat/tasks` returned:
  `500 {"message":"Unexpected chat service error"}`
  even when session creation and session message listing were working.

- Because of the instability above, frontend now sends duplicated fields:
  `sessionId + conversationId`
  `question + message + content`
  `knowledgeBaseIds + knowledge_base_ids`
  `llmModel + llm_model`
  `queryRewrite + query_rewrite`

This duplication exists only because the backend contract is not unified.

### C. Authorization API semantics

- `POST /admin/users/:id/roles` path itself works.
- Observed business responses:
  - `403 Actor cannot grant this role`
  - `404 Target user does not exist`
- This implies the backend expects a real backend user identifier in `:id`, not nickname-like text.
- Frontend label currently says `用户 ID`, which is technically correct but easy to misunderstand.

### D. Knowledge base visibility semantics

- Frontend internally distinguishes:
  - `private`
  - `tenant_public`
  - `official_public`
- Backend read payload may use either `visibility` or `scope`.
- Frontend currently has to derive public/private UI state from either field.

### E. Response envelope inconsistency

Different backend endpoints appear to return mixed shapes:

- standard envelope:
  ```json
  { "code": 0, "message": "ok", "data": ... }
  ```
- plain JSON object without envelope
- plain array
- SSE event stream

Frontend has several normalizers only because the response format is not uniform.

## 3. Recommended backend target contract

### Authentication

- Keep:
  - `POST /auth/login`
  - `POST /auth/register`
  - `POST /auth/logout`
- Either:
  - implement `POST /auth/refresh`
  - or officially remove refresh from contract and increase access token TTL
- Strong recommendation:
  if refresh is not supported, do not return `refresh_token` in the contract

- Standardize auth failure semantics:
  - missing token -> `401`
  - expired token -> `401`
  - invalid token -> `401`
  - no backend auth case should become `500`

### Chat

- Standardize on one session resource:
  - `GET /chat/sessions`
  - `POST /chat/sessions`
  - `GET /chat/sessions/:id/messages`

- Standardize on one generation model:
  preferred:
  - `POST /chat/tasks`
  - `GET /chat/tasks/:id/events`
  - `POST /chat/tasks/:id/cancel`

- Standardize task creation request body to exactly:
  ```json
  {
    "sessionId": "string",
    "question": "string",
    "knowledgeBaseIds": ["string"],
    "llmModel": "string",
    "queryRewrite": true
  }
  ```

- If stream fallback is intended, document it explicitly.
- If not intended, backend should make `/chat/tasks` stable enough that frontend no longer needs fallback probing.

### Knowledge bases / documents

- Standardize read/write field names to camelCase or snake_case, but not mixed.
- Recommended canonical fields:
  - `id`
  - `organizationId`
  - `name`
  - `description`
  - `visibility`
  - `status`
  - `version`
  - `createdAt`
  - `updatedAt`

- Visibility should use one explicit enum:
  - `private`
  - `tenant_public`
  - `official_public`

### Admin

- Keep:
  - `POST /admin/users/:id/roles`
  - `POST /admin/official-knowledge-bases`

- Document clearly whether `:id` means:
  - user id
  - email
  - account name
  - tenant-scoped unique key

- Keep business errors explicit:
  - actor cannot grant this role -> `403`
  - target user does not exist -> `404`

## 4. Highest-value backend fixes first

1. Normalize expired token handling to `401` instead of `500`.
2. Decide whether refresh exists. If not, remove it from the backend contract.
3. Freeze chat task creation contract:
   `POST /chat/tasks` with one canonical payload.
4. Freeze session resource naming:
   use `/chat/sessions` only.
5. Freeze visibility semantics:
   use `visibility` only, with explicit enum values.
6. Freeze response envelope:
   use `{ code, message, data }` for all JSON endpoints.

## 5. Why frontend looks complex today

The frontend complexity is mostly defensive compatibility code added because the backend contract is currently unstable in three dimensions at once:

- endpoint naming
- request field naming
- error semantics / response shapes

Once backend naming and payloads are frozen, a noticeable amount of fallback and normalization logic can be removed from the frontend.
