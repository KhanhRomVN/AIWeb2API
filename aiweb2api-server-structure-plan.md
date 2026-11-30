# AIWeb2API Server — Restructure & Clean Architecture Plan

> Giai đoạn 1 — Lập kế hoạch. Tài liệu này chỉ đề xuất kiến trúc và thứ tự triển khai; không sửa source code.
>
> Phạm vi quét: toàn bộ source trong `AIWeb2API(1).zip`.
> Mục tiêu: chuẩn hóa theo baseline kiến trúc server dùng chung với Code, Emulate, Proxy và Profile; giữ nguyên API contract, provider behavior, CLI behavior và runtime behavior.
> Ghi chú: ZIP không chứa `package.json`, `tsconfig`, cấu hình test hoặc test files. Những nội dung phụ thuộc build scripts, aliases, package exports và test runner cần được xác minh trong repository gốc trước khi triển khai.

---

## 0. Tóm tắt

- Source archive có **219 file**, trong đó **217 file `.ts/.tsx`**, với tổng cộng **38.062 dòng TypeScript/TSX** theo cách đếm dòng vật lý.
- `provider/` là khu vực lớn nhất: **134 file / 26.523 dòng**, gồm 14 provider adapter. Đây là cohesion hiện có cần được bảo toàn.
- Các nhóm lớn tiếp theo: `http/` (28 file / 2.812 dòng), `infra/` (9 / 2.627), `services/` (10 / 2.586), `database/` (8 / 789), `cli/` (3 / 749), `repositories/` (4 / 715), `utils/` (7 / 618), `bootstrap/` (5 / 315), `config/` (4 / 175), `domain/` (4 / 75).
- Kiến trúc hiện tại đã có một số phân vùng hữu ích (`http`, `services`, `repositories`, `database`, `provider`, `infra`) nhưng ranh giới dependency chưa chặt: services import singleton provider registry và infrastructure implementation; controllers còn xử lý orchestration, cache, filesystem và một phần nghiệp vụ; repositories phụ thuộc trực tiếp global datastore.
- `domain/` hiện rất mỏng. Một số contract provider và API error đang đặt trong domain dù không phải Domain Model.
- `provider/` vừa là adapter boundary vừa chứa một số logic dùng chung và Decision domain. Cần di chuyển phần sở hữu nghiệp vụ sang đúng layer, không làm phẳng hoặc phá module theo provider.
- Kiến trúc đích: `main.ts` → `startup/` → `bootstrap/` → `api/`, `application/`, `domain/`, `infrastructure/`, `presentation/cli/`.
- Tất cả server trong bộ dự án đều có `startup/`; AIWeb2API cũng phải có `startup/` để điều phối database, provider registration, HTTP/WS, background jobs và lifecycle cleanup.

## 1. Hiện trạng source

### 1.1. Phân bổ theo thư mục cấp cao

| Thư mục | File TS/TSX | Dòng |
|---|---:|---:|
| `provider/` | 134 | 26.523 |
| `http/` | 28 | 2.812 |
| `infra/` | 9 | 2.627 |
| `services/` | 10 | 2.586 |
| `database/` | 8 | 789 |
| `cli/` | 3 | 749 |
| `repositories/` | 4 | 715 |
| `utils/` | 7 | 618 |
| `bootstrap/` | 5 | 315 |
| `config/` | 4 | 175 |
| `(root)` | 1 | 78 |
| `domain/` | 4 | 75 |
| **Tổng** | **217** | **38.062** |

Ngoài TS/TSX, archive còn có asset WASM và một file Markdown trong Provider.

### 1.2. Cây thư mục hiện tại

```text
src/
├── index.ts
├── bootstrap/
│   ├── app.ts
│   ├── env.ts
│   ├── network-fix.ts
│   ├── process-handlers.ts
│   └── server.ts
├── cli/
│   ├── preferences.ts
│   ├── prompt.ts
│   └── welcome.ts
├── config/
│   ├── paths.ts
│   ├── runtime.ts
│   ├── server.config.ts
│   └── version.ts
├── database/
│   ├── accounts-db.ts
│   ├── accounts-migrations.ts
│   ├── config-db.ts
│   ├── datastore.ts
│   ├── index.ts
│   ├── metrics-db.ts
│   ├── schema.ts
│   └── sqlite.ts
├── domain/
│   ├── api.types.ts
│   ├── index.ts
│   ├── message.types.ts
│   └── provider.types.ts
├── http/
│   ├── controllers/
│   ├── middleware/
│   ├── responses.ts
│   └── routes/
├── infra/
│   ├── browser/
│   ├── http/
│   ├── proxy/
│   └── ws/
├── provider/
│   ├── _shared/
│   ├── claude/
│   ├── cline/
│   ├── codex/
│   ├── deepseek/
│   ├── freebuff/
│   ├── gemini/
│   ├── grok-build-cli/
│   ├── kimi/
│   ├── kiro/
│   ├── mistral/
│   ├── opencode/
│   ├── qwen/
│   ├── typesafe/
│   ├── zai-browser/
│   ├── cooldowns.ts
│   ├── manifest.ts
│   └── registry.ts
├── repositories/
├── services/
└── utils/
```

### 1.3. Các file có kích thước lớn cần ưu tiên review

| File | Dòng | Hướng xử lý |
|---|---:|---|
| `provider/kiro/kiro.provider.ts` | 1.803 | Tách theo capability bên trong Kiro: auth/token, chat/streaming, models, upload; giữ adapter facade ổn định |
| `provider/qwen/qwen.provider.ts` | 1.589 | Phân tách request orchestration, streaming transform và các capability độc lập |
| `provider/deepseek/deepseek.provider.ts` | 944 | Review và tách capability khi có cohesion độc lập |
| `provider/grok-build-cli/grok-build-cli.provider.ts` | 938 | Tách CLI/backend interaction khỏi provider facade nếu cần |
| `provider/claude/claude.provider.ts` | 919 | Review chat, auth, upload và streaming boundaries |
| `provider/kimi/kimi.provider.ts` | 910 | Review auth, upload, proxy và streaming responsibilities |
| `provider/kiro/kiro.sse-parser.ts` | 720 | Giữ parser riêng; chia thành decoder/normalizer chỉ khi có nhiều trách nhiệm thật sự |
| `cli/welcome.ts` | 635 | Tách presentation component nếu cần, không đưa vào server Application |
| `services/login.service.ts` | 617 | Tách use-case orchestration khỏi Browser/CDP/Proxy implementation |
| `services/provider.service.ts` | 504 | Chia catalog/configuration/registry use cases theo trách nhiệm |
| `infra/browser/cdp.service.ts` | 545 | Giữ ở Browser Infrastructure; tách client/session/events khi cần |
| `infra/http/impersonate-client.ts` | 483 | Giữ ở HTTP client Infrastructure; tách transport/config nếu có cohesion rõ |
| `infra/ws/websocket-server.ts` | 470 | Tách transport lifecycle và message routing nếu cần |
| `services/account.service.ts` | 415 | Tách account management, credentials và provider-account orchestration nếu cần |
| `http/controllers/account.controller.ts` | 374 | Mỏng hóa controller; chuyển application flow ra service/use case |

Không tách file chỉ để giảm số dòng. Mỗi lần tách phải tạo ra một trách nhiệm độc lập, có dependency rõ và có thể test riêng.

## 2. Vấn đề kiến trúc và mục tiêu

### 2.1. Startup, bootstrap và runtime lifecycle

Hiện tại `index.ts` là public entry/facade và bootstrap đã có `app.ts`, `server.ts`, `env.ts`, `network-fix.ts`, `process-handlers.ts`. Tuy nhiên startup responsibilities và runtime lifecycle cần được gom thành một orchestration flow rõ ràng.

Mục tiêu:

- `main.ts` là executable entry point.
- `startup/` bắt buộc có ở mọi server; điều phối trình tự chuẩn bị và khởi động các capability runtime.
- `bootstrap/` là Composition Root và runtime assembly: tạo Container, Express app, HTTP/WS server và đăng ký process handlers.
- `app.ts` chỉ tạo Express app; không listen và không tự khởi tạo database/provider singleton.
- `index.ts` không bị xóa máy móc: giữ làm public compatibility facade nếu extension hoặc consumer hiện tại import `startBackend()` từ đây. Cần xác minh consumer và package exports trước khi thay đổi.

Lifecycle cần được thiết kế theo nguyên tắc startup có thứ tự và shutdown theo thứ tự ngược. Nếu một startup task thất bại, chỉ cleanup những resource đã khởi tạo thành công.

### 2.2. Thiếu Dependency Injection xuyên suốt

Các Application Service hiện import trực tiếp singleton/implementation, ví dụ các dependency theo nhóm sau:

- `providerRegistry` từ Provider implementation.
- `createCDPService` và `browserInstanceManager` từ Browser Infrastructure.
- `proxyEvents` từ Proxy Infrastructure.
- Global datastore được các repository lấy trực tiếp.

Hệ quả:

- Unit test phải mock module hoặc singleton thay vì inject dependency.
- Thay Provider Registry, Browser, Proxy hoặc persistence có thể kéo theo thay đổi Application Service.
- Dependency graph không thể hiện rõ ở Composition Root.
- Lifecycle resource (browser, websocket, refresh worker, database) khó quản lý nhất quán.

Mục tiêu:

- Application định nghĩa Port/interface cho capability nó cần.
- Infrastructure triển khai các Port đó.
- `bootstrap/container.ts` tạo implementation và inject qua constructor.
- Không tạo Container framework phức tạp; dùng factory + typed object là đủ nếu phù hợp codebase.
- Không bắt buộc chuyển mọi helper thành injectable dependency. Chỉ inject dependency có side effect, lifecycle, I/O hoặc cần thay thế trong test.

### 2.3. Controller chứa orchestration và nghiệp vụ

Các controller cần review sâu:

| Controller | Dòng | Hướng xử lý |
|---|---:|---|
| `account.controller.ts` | 374 | Chuyển account management, credential, cache invalidation và presence flows sang Application Services |
| `chat.controller.ts` | 370 | Controller chỉ parse HTTP input, gọi SendMessage use case và stream kết quả ra HTTP/SSE |
| `decision.controller.ts` | 211 | Chuyển decision evaluation/provider selection sang Application/Domain |
| `config.controller.ts` | 196 | Chuyển config persistence và filesystem operations khỏi controller |
| `login.controller.ts` | 187 | Chuyển login orchestration sang Application; Browser/CDP/Proxy qua Ports |
| `proxy.routes.ts` | — | Không để route tự gọi Proxy Service/Certificate Manager; bổ sung `ProxyController` |
| `provider.routes.ts` | — | Cache invalidation phải được điều phối bởi Application Service, không nằm trong Route |
| `fs.controller.ts` | — | Filesystem truy cập qua Filesystem Port/Adapter |

Controller có thể xử lý HTTP-specific concern: parse/validate transport input, status code, headers, response mapping, SSE response lifecycle. Controller không tự chọn provider, mutate cache nghiệp vụ, truy cập DB, đọc filesystem hoặc tạo CDP client.

### 2.4. Domain Separation chưa rõ

Hiện `domain/` chỉ có 4 file / 75 dòng. Một số nội dung không thuộc Domain Model:

- `domain/provider.types.ts`: provider adapter contract/transport contract cần được phân loại lại; contract mà Application sử dụng nên đặt ở `application/ports/providers/`. Provider-specific wire types nằm ngay trong provider adapter.
- `domain/api.types.ts`: API error không phải Domain Model. Chuyển application-level error sang `application/errors/`; HTTP response DTO nằm ở `api/contracts/`.
- `domain/message.types.ts`: chỉ giữ trong `domain/chat/` nếu type biểu diễn khái niệm nghiệp vụ độc lập với API/provider payload. Nếu chỉ là DTO, chuyển sang layer sở hữu nó.
- `provider/_shared/decision/`: Decision presets, validation, models và business rules không thuộc Provider shared infrastructure. Chuyển sang `domain/decision/` hoặc `application/services/decision/` tùy trách nhiệm.

Không cố tạo Entity/Value Object nếu nghiệp vụ hiện tại chỉ cần type/validation đơn giản. Domain layer chỉ chứa business rules độc lập với framework, database và provider protocol.

### 2.5. Infrastructure và Persistence đang phân tán

Hiện có `database/`, `repositories/`, `infra/`, `provider/` riêng. Các nhóm này có thể được tổ chức lại theo vai trò:

- Database engine, connection, migration, schema: `infrastructure/persistence/sqlite/`.
- Repository implementation: `infrastructure/persistence/repositories/`.
- DB row ↔ application/domain model: `infrastructure/persistence/mappers/`.
- Provider adapters: `infrastructure/providers/`.
- Browser/CDP, HTTP client, Proxy, WebSocket, filesystem, process, networking: `infrastructure/`.

Application không được import SQLite, `getDataStore()`, CDP concrete class, Proxy service hoặc Provider registry implementation.

### 2.6. Provider module cohesion cần được bảo toàn

Danh sách 14 provider hiện tại:

`claude`, `cline`, `codex`, `deepseek`, `freebuff`, `gemini`, `grok-build-cli`, `kimi`, `kiro`, `mistral`, `opencode`, `qwen`, `typesafe`, `zai-browser`.

Đây là cách nhóm tốt vì mỗi adapter có wire protocol, auth, stream parser, upload và model metadata riêng.

Mục tiêu:

- Mỗi Provider là một adapter độc lập dưới `infrastructure/providers/<provider>/`.
- Mỗi Provider expose một facade/adapter đáp ứng Application Port.
- Provider-specific types, parsers, constants, auth helpers, upload handlers ở bên trong module Provider tương ứng.
- Shared Provider infrastructure chỉ chứa logic thật sự dùng chung và không chứa nghiệp vụ Decision/Account/Chat.
- Không buộc mọi Provider có cùng số thư mục. Chỉ tạo `auth/`, `chat/`, `models/`, `streaming/`, `files/` khi Provider có đủ độ phức tạp.
- Không để Application Service đọc `provider.constructor.config` hoặc truy cập các field private của adapter. Dùng Provider Descriptor/Metadata contract rõ ràng.

## 3. Target Architecture

### 3.1. Preview structure

```text
src/
├── main.ts
├── index.ts                         # public compatibility facade nếu consumer hiện tại cần
├── app.ts                           # create Express application; không listen
│
├── bootstrap/
│   ├── container.ts                 # Composition Root, tạo và inject dependencies
│   ├── server.ts                    # HTTP/WS server assembly và lifecycle
│   ├── env.ts                       # environment loading/validation
│   ├── network-fix.ts               # process/network bootstrap workaround
│   └── process-handlers.ts          # uncaughtException, unhandledRejection, signals
│
├── startup/
│   ├── startup.runner.ts            # điều phối startup tasks và rollback/cleanup
│   └── tasks/
│       ├── initialize-persistence.task.ts
│       ├── register-provider-adapters.task.ts
│       ├── initialize-runtime-services.task.ts
│       ├── start-http-server.task.ts
│       ├── start-websocket-server.task.ts
│       └── start-account-refresh.task.ts
│
├── config/
│   ├── server.config.ts
│   ├── runtime.ts
│   ├── paths.ts
│   └── version.ts
│
├── api/
│   ├── controllers/
│   │   ├── accounts/
│   │   │   ├── account.controller.ts
│   │   │   ├── account-import.controller.ts
│   │   │   ├── account-token.controller.ts
│   │   │   ├── account-browser.controller.ts
│   │   │   └── account-presence.controller.ts
│   │   ├── chat/chat.controller.ts
│   │   ├── config/config.controller.ts
│   │   ├── decision/decision.controller.ts
│   │   ├── filesystem/filesystem.controller.ts
│   │   ├── health/health.controller.ts
│   │   ├── login/login.controller.ts
│   │   ├── providers/provider.controller.ts
│   │   ├── providers/models.controller.ts
│   │   ├── proxy/proxy.controller.ts
│   │   ├── stats/stats.controller.ts
│   │   ├── uploads/upload.controller.ts
│   │   └── events/event-logging.controller.ts
│   ├── routes/
│   │   ├── index.ts
│   │   ├── account.routes.ts
│   │   ├── chat.routes.ts
│   │   ├── config.routes.ts
│   │   ├── decision.routes.ts
│   │   ├── filesystem.routes.ts
│   │   ├── login.routes.ts
│   │   ├── provider.routes.ts
│   │   ├── proxy.routes.ts
│   │   ├── stats.routes.ts
│   │   ├── upload.routes.ts
│   │   └── model.routes.ts
│   ├── middleware/
│   │   └── error-handler.middleware.ts
│   ├── contracts/                   # HTTP request/response DTOs; no domain rules
│   └── http/
│       └── responses.ts             # HTTP response helpers/envelopes
│
├── application/
│   ├── errors/
│   │   └── app.error.ts
│   ├── ports/
│   │   ├── persistence/
│   │   │   ├── account-repository.port.ts
│   │   │   ├── config-repository.port.ts
│   │   │   ├── metrics-repository.port.ts
│   │   │   └── model-stats-repository.port.ts
│   │   ├── providers/provider-registry.port.ts
│   │   ├── browser/browser-session.port.ts
│   │   ├── proxy/proxy-control.port.ts
│   │   ├── filesystem/filesystem.port.ts
│   │   ├── presence/presence-store.port.ts
│   │   └── websocket/websocket-server.port.ts
│   ├── services/
│   │   ├── accounts/
│   │   │   ├── account-management.service.ts
│   │   │   ├── account-import.service.ts
│   │   │   └── account-credential.service.ts
│   │   ├── chat/
│   │   │   ├── send-message.service.ts
│   │   │   └── provider-cooldown.service.ts
│   │   ├── providers/
│   │   │   ├── provider-catalog.service.ts
│   │   │   ├── model-catalog.service.ts
│   │   │   └── upload-file.service.ts
│   │   ├── login/
│   │   │   ├── provider-login.service.ts
│   │   │   └── browser-credential-capture.service.ts
│   │   ├── metrics/
│   │   │   ├── metrics-write.service.ts
│   │   │   └── usage-query.service.ts
│   │   ├── config/configuration.service.ts
│   │   ├── presence/presence.service.ts
│   │   ├── decision/evaluate-decision.service.ts
│   │   ├── proxy/proxy-management.service.ts
│   │   └── filesystem/directory-listing.service.ts
│   └── jobs/
│       └── account-refresh.job.ts
│
├── domain/
│   ├── chat/
│   │   └── message.ts               # chỉ giữ nếu là domain concept thực sự
│   └── decision/
│       ├── decision.types.ts
│       ├── decision.models.ts
│       ├── decision.presets.ts
│       ├── decision.constants.ts
│       └── decision.validation.ts
│
├── infrastructure/
│   ├── persistence/
│   │   ├── sqlite/
│   │   │   ├── accounts/
│   │   │   │   ├── accounts.database.ts
│   │   │   │   └── accounts.migrations.ts
│   │   │   ├── metrics/
│   │   │   │   ├── metrics.database.ts
│   │   │   │   └── metrics.migrations.ts
│   │   │   ├── config/
│   │   │   │   ├── config.database.ts
│   │   │   │   └── config.migrations.ts
│   │   │   ├── datastore.ts
│   │   │   ├── schema.ts
│   │   │   └── sqlite.ts
│   │   ├── repositories/
│   │   │   ├── account.repository.ts
│   │   │   ├── config.repository.ts
│   │   │   ├── metrics.repository.ts
│   │   │   └── model-stats.repository.ts
│   │   └── mappers/
│   │
│   ├── providers/
│   │   ├── registry/provider-registry.ts
│   │   ├── manifest.ts
│   │   ├── shared/
│   │   │   ├── auth/
│   │   │   ├── constants/
│   │   │   ├── http/
│   │   │   ├── proxy/
│   │   │   ├── sse/
│   │   │   └── thinking/
│   │   ├── claude/
│   │   ├── cline/
│   │   ├── codex/
│   │   ├── deepseek/
│   │   ├── freebuff/
│   │   ├── gemini/
│   │   ├── grok-build-cli/
│   │   ├── kimi/
│   │   ├── kiro/
│   │   ├── mistral/
│   │   ├── opencode/
│   │   ├── qwen/
│   │   ├── typesafe/
│   │   └── zai-browser/
│   │
│   ├── browser/
│   │   ├── cdp/
│   │   └── profiles/
│   ├── http-client/
│   ├── proxy/
│   │   ├── proxy.service.ts
│   │   └── certificate-manager.ts
│   ├── websocket/
│   │   └── websocket-server.ts
│   ├── filesystem/
│   ├── process/
│   ├── security/
│   ├── observability/
│   │   └── logger.ts
│   └── networking/
│
└── presentation/
    └── cli/
        ├── welcome.ts
        ├── prompt.ts
        └── preferences.ts
```

**Lưu ý về tree:** Đây là target tree định hướng, không phải yêu cầu tạo tất cả folder rỗng. Chỉ tạo file/folder khi có source thực tế chuyển vào. `main.ts` là executable entry; `index.ts` chỉ được giữ nếu cần public compatibility API.

### 3.2. Phân biệt các layer

| Layer | Chịu trách nhiệm | Không được làm |
|---|---|---|
| `api/` | Express routes, controllers, middleware, HTTP DTO/response, SSE transport | Truy cập DB/Provider/Browser implementation hoặc chứa business orchestration |
| `application/` | Use cases, orchestration, jobs, ports, application errors | Import Express, SQLite, Provider concrete adapter hoặc Browser concrete service |
| `domain/` | Business rules, domain types/value objects/invariants | Import framework, HTTP, database, provider protocol |
| `infrastructure/` | Adapter, DB, filesystem, browser, proxy, HTTP client, websocket, process | Tự quyết định business workflow ngoài adapter responsibility |
| `bootstrap/` | Composition Root và runtime assembly | Chứa business rules |
| `startup/` | Orchestrate startup tasks và cleanup | Trở thành nơi chứa toàn bộ service runtime hoặc logic nghiệp vụ |
| `presentation/cli/` | CLI interaction, prompt, welcome UI | Phụ thuộc vào Express controller |

### 3.3. Dependency Direction

```text
API / Presentation
        |
        v
   Application -----------+
        |                 |
        v                 | depends on abstractions
      Domain              |
                          v
                  Infrastructure Adapters

Bootstrap / Startup: tạo và nối implementation với Application Ports.
```

Quy tắc:

1. `domain/` không import `application/`, `api/`, `infrastructure/` hoặc framework.
2. `application/` chỉ phụ thuộc Domain và các Port/contract do chính Application sở hữu.
3. `api/` gọi Application Service/Use Case; không truy cập Repository hoặc Provider Adapter trực tiếp.
4. `infrastructure/` implement các Port và không import ngược API Controller.
5. `bootstrap/` là nơi duy nhất biết đồng thời Application abstraction và Infrastructure implementation để wiring.
6. `startup/` gọi startup task thông qua các dependency đã được inject; không tự import global singleton.
7. Không tạo vòng phụ thuộc giữa Provider Adapter và Account/Chat/Metrics Application.

### 3.4. Composition Root và Container

Container nên là typed factory/object đơn giản, không cần DI framework nếu dự án chưa cần.

Ví dụ định hướng:

```typescript
export function createContainer() {
  const accountRepository = new SqliteAccountRepository(/* datastore */);
  const providerAdapters = createProviderAdapters(/* infrastructure dependencies */);
  const providerRegistry = new ProviderRegistry(providerAdapters);
  const browserSession = new CdpBrowserSession(/* browser infrastructure */);
  const proxyControl = new ProxyControlAdapter(/* proxy infrastructure */);

  const accountService = new AccountManagementService({
    accountRepository,
    providerRegistry,
  });

  const sendMessageService = new SendMessageService({
    accountRepository,
    providerRegistry,
  });

  return {
    accountRepository,
    providerRegistry,
    browserSession,
    proxyControl,
    accountService,
    sendMessageService,
  };
}
```

Đây là pseudo implementation để thể hiện dependency direction; tên constructor và tham số phải điều chỉnh theo source thực tế khi triển khai.

Nguyên tắc DI:

- Inject repository, provider registry, browser, proxy, filesystem, websocket và clock/metrics khi có side effect hoặc cần thay thế trong test.
- Không inject mọi pure function/helper.
- Không để service tự import singleton để lấy dependency.
- Container quản lý lifecycle của shared runtime resources; không tạo lại browser/server/database connection mỗi request.
- Có thể dùng factory per request cho dependency có scope riêng, nhưng phải thể hiện rõ trong container.

### 3.5. Startup và Shutdown Flow

```text
main.ts
  |
  v
startup.runner
  |
  ├── load/validate environment
  ├── initialize persistence connections and migrations
  ├── create application container
  ├── register provider adapters
  ├── initialize runtime infrastructure
  ├── create Express application
  ├── start HTTP server
  ├── start WebSocket server
  └── start account refresh job
          |
          v
      Runtime Ready

Shutdown (reverse dependency order):
  stop background jobs
  -> stop accepting HTTP requests
  -> close WebSocket sessions/server
  -> dispose browser/proxy resources
  -> close database connections
  -> exit process
```

- Startup task phải idempotent hoặc có guard để tránh khởi tạo trùng.
- Mỗi task khởi tạo resource phải trả về disposer/cleanup hoặc đăng ký lifecycle cleanup rõ ràng.
- Nếu startup task lỗi, rollback các task đã chạy thành công theo thứ tự ngược.
- `process-handlers.ts` chỉ chuyển tín hiệu/process error vào lifecycle coordinator; không tự đóng một vài resource rời rạc.
- Giữ nguyên thời điểm khởi chạy account refresh nếu behavior hiện tại phụ thuộc HTTP readiness; nếu thay đổi phải có test/integration evidence.

## 4. Provider Adapter Design

### 4.1. Cấu trúc provider đề xuất

Ví dụ Kiro sau khi tách capability:

```text
infrastructure/providers/kiro/
├── index.ts
├── kiro.provider.ts                 # adapter facade implements Provider Port
├── kiro.types.ts                    # provider-specific types
├── auth/
│   ├── kiro-auth.service.ts
│   └── kiro-token.service.ts
├── chat/
│   └── kiro-chat.service.ts
├── streaming/
│   ├── kiro-sse-parser.ts
│   ├── kiro-event-decoder.ts
│   └── kiro-thinking-parser.ts
├── models/
│   └── kiro-model-catalog.ts
├── files/
│   └── kiro-upload.service.ts
└── constants/
    └── kiro.constants.ts
```

Cấu trúc trên là ví dụ. Chỉ tạo folder khi file/capability tồn tại và có cohesion độc lập. Các provider nhỏ có thể giữ ít file hơn.

### 4.2. Provider boundary

Application không nên phụ thuộc vào các class provider cụ thể. Provider Port nên thể hiện capability mà use case cần, ví dụ:

- Resolve provider/model metadata.
- Execute chat completion/stream.
- Refresh/validate credential nếu use case cần.
- Upload file nếu provider hỗ trợ.

Các khả năng tùy chọn nên được biểu diễn bằng capability contract rõ ràng, không dùng kiểm tra kiểu mơ hồ hoặc truy cập thuộc tính implementation.

### 4.3. Shared Provider Infrastructure

Chỉ giữ các thành phần dùng chung thực sự:

- SSE line reader/stream primitives.
- Thinking-tag parser primitives.
- Cookie/auth parsing utilities dùng chung.
- Provider HTTP response guard và provider-specific error normalization.
- Shared proxy request/sniffing primitives nếu có nhiều adapter sử dụng.
- Constants ở phạm vi provider adapters.

Không đặt Decision presets/models/business validation trong Provider shared infrastructure.

## 5. File Mapping

| Hiện tại | Đích đề xuất | Ghi chú |
|---|---|---|
| `index.ts` | `main.ts` + `index.ts` compatibility facade | Chỉ chuyển executable behavior; giữ public `startBackend()` nếu consumer cần |
| `bootstrap/app.ts` | `app.ts` | `createApp()` không listen và không tự tạo singleton |
| `bootstrap/server.ts` | `bootstrap/server.ts` | Runtime server assembly và lifecycle |
| `bootstrap/env.ts` | `bootstrap/env.ts` hoặc `config/env.ts` | Chọn một nơi duy nhất; không duplicate environment parsing |
| `bootstrap/network-fix.ts` | `bootstrap/network-fix.ts` | Giữ bootstrap-only side effect |
| `bootstrap/process-handlers.ts` | `bootstrap/process-handlers.ts` | Delegates cleanup cho lifecycle coordinator |
| `cli/*` | `presentation/cli/*` | Tách CLI presentation khỏi backend application |
| `config/*` | `config/*` | Runtime config/path/version giữ ở config; không gom constants nghiệp vụ vào đây |
| `http/controllers/*` | `api/controllers/*` | Giữ route/controller naming nhất quán |
| `http/routes/*` | `api/routes/*` | Routes chỉ ánh xạ endpoint và controller handler |
| `http/middleware/*` | `api/middleware/*` | HTTP pipeline middleware |
| `http/responses.ts` | `api/http/responses.ts` | HTTP response helper |
| `services/chat.service.ts` | `application/services/chat/send-message.service.ts` | Chuyển orchestration ra khỏi provider implementation |
| `services/account.service.ts` | `application/services/accounts/*` | Chia theo use case độc lập nếu cần |
| `services/login.service.ts` | `application/services/login/*` | Browser/CDP/Proxy qua Ports |
| `services/provider.service.ts` | `application/services/providers/*` | Catalog/config use cases; registry implementation ở Infrastructure |
| `services/metrics.service.ts` | `application/services/metrics/*` | Business/application metrics workflow |
| `services/presence.service.ts` | `application/services/presence/*` | Presence use case; storage qua Port |
| `services/config.service.ts` | `application/services/config/*` | Config workflow; persistence qua Port |
| `services/upload.service.ts` | `application/services/providers/upload-file.service.ts` hoặc `application/services/uploads/*` | Xác định theo ownership/use case thực tế |
| `services/cooldown.service.ts` | `application/services/chat/provider-cooldown.service.ts` | Nếu cooldown là policy của chat orchestration; provider-specific cooldown data ở adapter |
| `services/account-refresh.service.ts` | `application/jobs/account-refresh.job.ts` | Job nghiệp vụ được Startup khởi chạy |
| `repositories/*` | `infrastructure/persistence/repositories/*` | Implement Application Repository Ports |
| `database/*` | `infrastructure/persistence/sqlite/*` | Connection/schema/migration/datastore |
| `infra/browser/*` | `infrastructure/browser/*` | CDP, browser manager, profile context |
| `infra/http/*` | `infrastructure/http-client/*` | Impersonation client, cookie jar, HTTP client |
| `infra/proxy/*` | `infrastructure/proxy/*` | Proxy runtime/certificate manager |
| `infra/ws/*` | `infrastructure/websocket/*` | WebSocket server adapter |
| `provider/*` | `infrastructure/providers/*` | Giữ từng provider module riêng |
| `provider/_shared/decision/*` | `domain/decision/*` + `application/services/decision/*` | Chia business rules và use-case orchestration |
| `domain/provider.types.ts` | `application/ports/providers/*` hoặc provider-specific types | Phân loại theo owner/abstraction thực tế |
| `domain/api.types.ts` | `application/errors/*` hoặc `api/contracts/*` | Phân biệt application error với HTTP DTO |
| `domain/message.types.ts` | `domain/chat/*` hoặc `api/contracts/*` | Chỉ giữ ở Domain nếu là business concept |
| `utils/logger.ts` | `infrastructure/observability/logger.ts` | Logger implementation là infrastructure |
| `utils/jwt-helper.ts` | `infrastructure/security/*` | JWT crypto/encoding implementation |
| `utils/kill-port.ts` | `infrastructure/process/*` | Process/port OS interaction |
| `utils/net.ts` | `infrastructure/networking/*` | Nếu thực hiện network I/O; pure address helpers có thể ở shared utility sở hữu |
| `utils/tokenizer.ts` | `infrastructure/tokenization/*` hoặc `application/ports/tokenizer.port.ts` + adapter | Chọn theo việc tokenizer là external runtime hay business abstraction |
| `utils/thinking-timer.ts` | `infrastructure/providers/shared/thinking/*` | Nếu gắn với provider stream protocol; nếu là pure domain rule thì đặt theo owner |
| `utils/api-error.ts` | `application/errors/*` và HTTP mapper | Không để application error phụ thuộc HTTP |

## 6. Implementation Plan

Nguyên tắc triển khai:

- Chia theo phase; mỗi task nhỏ, có compile/test trước khi chuyển tiếp.
- Không thay đổi endpoint path, HTTP method, response schema, status semantics, WebSocket event name/payload, Provider protocol hoặc CLI interaction nếu không có task migration riêng.
- Mỗi lần di chuyển import phải tìm toàn bộ consumer, bao gồm `index.ts`, extension entry, tests và scripts ở repository gốc.
- Giữ compatibility facade khi cần; chỉ xóa facade sau khi xác minh không còn consumer.
- Không đồng thời refactor business behavior và di chuyển file trong cùng một thay đổi lớn nếu có thể tách riêng.

### Phase 1 — Chuẩn hóa Entry Point, Bootstrap và Startup

1. Xác minh `index.ts` exports và consumer bên ngoài.
2. Tách `main.ts` làm executable entry point.
3. Giữ `index.ts` làm compatibility facade/public API khi cần.
4. Chuẩn hóa `app.ts` thành `createApp(dependencies)`; không tự listen.
5. Tạo `startup/startup.runner.ts` và startup task registration.
6. Gom lifecycle cleanup cho HTTP, WebSocket, background refresh, Browser/Proxy và DB.
7. Đưa dependency wiring vào `bootstrap/container.ts`.

Acceptance:
- CLI/backend entry hiện tại vẫn khởi động đúng.
- Import `startBackend()` hiện hữu không bị phá.
- Startup failure rollback được resource đã tạo.
- SIGINT/SIGTERM đóng resource theo thứ tự hợp lý.

### Phase 2 — API Layer và Controller

1. Di chuyển `http/` sang `api/`.
2. Tạo `ProxyController`; bỏ business calls khỏi proxy routes.
3. Mỏng hóa account/chat/config/login/decision/filesystem controllers.
4. Chuyển cache invalidation và provider orchestration vào Application Service.
5. Đưa request/response DTO vào `api/contracts/`.
6. Chuẩn hóa HTTP error mapping tại middleware.

Acceptance:
- Route chỉ khai báo endpoint + middleware + controller handler.
- Controller không import database, repository implementation hoặc provider concrete adapter.
- Response/status/header/SSE behavior không đổi.

### Phase 3 — Application Ports và Constructor Injection

1. Định nghĩa Repository Ports cho account/config/metrics/model stats.
2. Định nghĩa Provider Registry/Provider capability Port.
3. Định nghĩa Browser Session, Proxy Control, Filesystem, Presence Store và WebSocket Ports theo use case thật.
4. Refactor Application Services sang constructor injection.
5. Chuyển global singleton usage ra khỏi Application.
6. Wire Infrastructure adapter trong Container.

Acceptance:
- Application không import `infra`, `database`, concrete provider hoặc Express.
- Use case test có thể inject fake/mock Port mà không cần boot server/SQLite.
- Không còn duplicate global registry/service singleton trong cùng runtime.

### Phase 4 — Application Services và Jobs

1. Tách account management/import/credential workflows.
2. Tách chat send-message orchestration khỏi HTTP streaming adapter.
3. Tách provider catalog/model catalog/upload workflows.
4. Tách login flow khỏi CDP/browser/proxy implementation.
5. Chuyển account refresh thành Application Job được Startup quản lý.
6. Tách metrics write/query và presence workflow nếu có use case độc lập.
7. Tách Decision use case khỏi Provider shared code.

Acceptance:
- Service có một capability/use-case responsibility rõ.
- HTTP response concerns không lọt vào Application.
- Application job có start/stop lifecycle rõ ràng.

### Phase 5 — Persistence và Infrastructure

1. Di chuyển database connection/schema/migration vào `infrastructure/persistence/sqlite/`.
2. Đổi repositories thành implementation của Application Ports.
3. Inject datastore/connection vào Repository constructor.
4. Tách DB row mapping khỏi Domain/Application types.
5. Gom Browser, HTTP client, Proxy, WebSocket vào Infrastructure namespace.
6. Chuẩn hóa disposal/close của runtime resources.

Acceptance:
- Repository không tự lấy global datastore.
- Application không import SQLite types.
- Infrastructure implementation có thể thay thế bằng fake adapter trong test.

### Phase 6 — Provider Adapter Cohesion

1. Di chuyển toàn bộ provider modules vào `infrastructure/providers/`.
2. Giữ nguyên provider facade/export để tránh thay đổi Registry và consumers ngoài ý muốn.
3. Di chuyển shared SSE/auth/http/thinking/proxy primitives vào `providers/shared/`.
4. Di chuyển Decision domain ra khỏi provider shared.
5. Tách Kiro và Qwen theo capability có cohesion rõ.
6. Review các provider lớn còn lại; chỉ tách khi có responsibility độc lập.
7. Định nghĩa Provider Descriptor/Metadata contract; bỏ truy cập implementation internals.

Acceptance:
- Mỗi provider vẫn hoạt động độc lập và pass protocol tests.
- Không provider nào import Account/Chat/Metrics Application Service.
- Provider-specific type không bị đưa thành global shared type chỉ để thuận tiện.

### Phase 7 — Domain, Types và Error Boundaries

1. Xác định `message.types.ts` là domain concept hay API DTO.
2. Đưa Decision models/presets/validation vào Domain.
3. Đặt Application errors trong `application/errors/`.
4. Đặt HTTP contracts trong `api/contracts/`.
5. Đặt provider wire types ngay trong từng adapter.
6. Xóa type duplication sau khi xác minh semantics giống nhau.

Acceptance:
- Domain không có Express/SQLite/provider protocol dependency.
- API DTO, Domain Model, Provider Wire Type và DB Row phân biệt rõ.
- Error mapping có một đường đi rõ: Domain/Application Error → HTTP response.

### Phase 8 — Verification và Cleanup

1. Chạy build/typecheck theo script thực tế của repo gốc.
2. Chạy unit, integration và provider protocol tests.
3. Kiểm tra route inventory trước/sau.
4. Kiểm tra WebSocket event inventory trước/sau.
5. Kiểm tra Provider manifest/registry inventory trước/sau.
6. Kiểm tra startup/shutdown trên Windows/Linux nếu được hỗ trợ.
7. Xóa compatibility shim chỉ sau khi xác minh hết consumer.
8. Cập nhật kiến trúc README và dependency rules.

## 7. Risk và nội dung cần xác minh

| ID | Rủi ro / điểm cần xác minh | Hành động bắt buộc |
|---|---|---|
| R01 | `index.ts` có public export `startBackend()` | Tìm tất cả consumer, scripts, extension entry và package exports; không xóa khi chưa xác minh |
| R02 | Provider adapters có wire protocol riêng | Chạy provider-level tests và kiểm tra request/response/stream fixtures sau mỗi lần di chuyển |
| R03 | Kiro/Qwen file lớn, refactor có thể đổi thứ tự token/event | Tách parser/transformer với golden tests hoặc recorded fixtures |
| R04 | Chat streaming kết hợp HTTP/SSE và provider stream | Phân chia transport stream và provider stream; giữ nguyên backpressure, cancellation, error semantics |
| R05 | Account refresh là background job | Giữ interval, scheduling, locking, retry và shutdown semantics hiện tại |
| R06 | Browser/CDP và Proxy quản lý process/socket | Phải có disposer và integration test lifecycle |
| R07 | Nhiều SQLite database/schema | Giữ nguyên file location, migration order, schema version và transaction semantics |
| R08 | WebSocket event payload có thể là public contract | Lập inventory event name/payload; không đổi trong restructure |
| R09 | `provider.constructor.config` hoặc internal metadata access | Thay bằng Provider Descriptor contract, không đọc property implementation |
| R10 | Không có package/tsconfig/test metadata trong ZIP | Xác minh từ repo gốc trước khi cập nhật scripts, paths, aliases hoặc package exports |

## 8. Quy tắc Clean Code cho Executor

- Không thêm comment mới vào code trừ khi giải thích một constraint phi hiển nhiên mà tên/kiểu không thể diễn đạt.
- Không đổi indentation/formatting ngoài phạm vi cần thiết của file đang sửa.
- Không tạo folder/file rỗng để làm đẹp cây thư mục.
- Không tạo `shared/`, `common/`, `utils/` tổng hợp mới nếu chưa có ownership và nhiều consumer thực sự.
- Không chuyển pure function vào DI chỉ vì muốn mọi thứ đều injectable.
- Không dùng singleton làm đường tắt vượt qua constructor injection.
- Không để controller gọi repository/provider/infrastructure implementation.
- Không để Application import Express, SQLite, CDP hoặc Provider concrete class.
- Không đặt API DTO, DB row, Provider wire type và Domain model chung trong một `types/` folder.
- Không tạo abstraction/interface chỉ có một implementation nếu không tạo ra ranh giới hữu ích hoặc khả năng thay thế/test cần thiết.
- Mỗi module có public entry rõ ràng; hạn chế import sâu vào internal file của module khác.
- Giữ provider folder tự chủ; không gom provider-specific helper vào global utils.
- Mỗi task restructure phải build/typecheck được và có test phù hợp.

## 9. Definition of Done

- [ ] `main.ts`, `app.ts`, `bootstrap/` và `startup/` có trách nhiệm tách biệt.
- [ ] `startup/` điều phối startup tasks và rollback/cleanup.
- [ ] Container là Composition Root duy nhất cho application/infrastructure wiring.
- [ ] API Routes không chứa business orchestration.
- [ ] Controllers chỉ xử lý HTTP transport concerns.
- [ ] Application Services dùng constructor injection và phụ thuộc Ports.
- [ ] Domain không phụ thuộc framework, persistence hoặc provider protocol.
- [ ] Repository implementations nằm trong Infrastructure và implement Application Ports.
- [ ] Provider adapters nằm trong Infrastructure và giữ cohesion theo provider.
- [ ] Browser, Proxy, HTTP client, WebSocket và filesystem có lifecycle/adapter boundary rõ.
- [ ] API route/method/status/response contracts không đổi nếu không có migration được phê duyệt.
- [ ] Provider behavior, SSE chunks, token metadata và error semantics không đổi ngoài ý muốn.
- [ ] WebSocket event contract không đổi ngoài ý muốn.
- [ ] Database migration, data location và schema compatibility được xác nhận.
- [ ] Build/typecheck/test chạy bằng scripts thực tế của repository gốc.
- [ ] Không còn import ngược giữa layer và không còn vòng dependency mới.

---

## 10. Kết luận

Nên lấy kiến trúc ở mục 3 làm target structure cho AIWeb2API.

Ba quyết định quan trọng nhất:

1. **Provider là Infrastructure Adapter:** giữ 14 module theo provider; Application giao tiếp qua Provider Port/Descriptor và không phụ thuộc class cụ thể.
2. **Application điều phối nghiệp vụ:** Account, Chat, Login, Metrics, Presence, Provider Catalog, Decision và các background jobs thuộc Application; HTTP chỉ là transport.
3. **Startup là thành phần bắt buộc:** quản lý persistence, provider registration, runtime services, HTTP/WS, account refresh và shutdown lifecycle.

Không nên biến 14 Provider thành một framework abstraction quá mức. Cần đầu tư abstraction ở boundary hệ thống; bên trong từng Provider chỉ tách capability khi có trách nhiệm độc lập. Restructure phải ưu tiên giữ nguyên behavior và tạo dependency direction có thể kiểm chứng, thay vì chỉ thay đổi tên thư mục.
