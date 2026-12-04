# Security Summary

- **Reviewed Surface & Files**:
  - Server entry point & WebSocket bridge (`/server.ts`), local PC connector (`/src/server/pcAgentTemplate.ts`), server input/header/payload guards (`/src/server/serverSecurity.ts`), path confinement utilities (`/src/shared/workspaceUtils.ts`), engineering scanner (`/src/server/codingGeniusKnowledge.ts`), safe Markdown parser & renderer (`/src/utils/markdownParser.ts`, `/src/components/ChatMarkdown.tsx`), and project dependencies (`bun audit`).
- **Issues Resolved**:
  - **Shell / Host Header Injection in PC Launchers (`/server.ts`)**: `req.get('x-forwarded-host') || req.get('host')` was previously interpolated directly into Windows `.bat` and macOS `.command` launcher downloads. Added strict hostname validation (`sanitizeHostHeader` allowing only `[a-zA-Z0-9.-]+(?::\d{1,5})?` with valid ports and fallback to `localhost:3000`).
  - **Symlink Traversal in PC Agent (`/src/server/pcAgentTemplate.ts`)**: Upgraded `resolveSafe` to async `fs.realpath` canonical boundary checks (and parent directory checks for new files) across `read_file`, `write_file`, `create_file`, `delete_file`, and `search_files`, plus 512 KB byte caps.
  - **Unbounded WebSocket Payloads & Unsanitized File Paths (`/server.ts`, `/src/server/serverSecurity.ts`)**: Bounded `WebSocketServer` `maxPayload` to 2 MB, enforced `isSafeRelativePath` filtering and deduplication (`sanitizeFilePathsList`) on `agent:ready` and `pc:folder_mounted`, sanitized `clientId` and `label`, added `512 KB` byte limits on file drafts/saves, and enforced `isSafeRelativePath` on `file:open`.
  - **API Input Validation, Rate Limiting & HTTP Headers (`/server.ts`)**: Added per-IP sliding-window rate limiters for `/api/ai/chat` and `/api/memory`, capped prompt length (`<= 8000` chars) and memory entry length (`<= 500` chars), and configured `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
  - **XSS-Safe Rich Markdown Rendering (`/src/utils/markdownParser.ts`, `/src/components/ChatMarkdown.tsx`)**: Implemented pure React AST rendering without `dangerouslySetInnerHTML`, neutralizing unsafe link schemes (`javascript:`, `data:`) via `isSafeHttpUrl`.
- **Safeguards Verified**:
  - Secrets (`GEMINI_API_KEY`) stay strictly server-side in `process.env`.
  - Pre-confirmation Diff staging isolates AI edits until explicitly approved by the user.
  - `bun audit` confirmed zero high/critical issues (only 3 moderate build-time advisories inside `vite-plugin-pwa > workbox-build`, never exposed at runtime).

## PoC Verification

- **PoC 1 — Host Header Command Injection Neutralized**:
  - Request: `GET /api/agent/launcher?room=<ROOM>&os=win` with header `X-Forwarded-Host: evil.com & calc.exe`.
  - Verified Output: Returned script points strictly to `http://localhost:3000/api/agent/script?room=...`; `evil.com` and `& calc.exe` were rejected by `sanitizeHostHeader`.
- **PoC 2 — Path Traversal & Unsanitized WebSocket File List Rejected**:
  - Unit tests (`src/shared/workspaceUtils.test.ts`, `src/server/serverSecurity.test.ts`): `../etc/passwd`, `src/../../secret.env`, and `C:\Windows\win.ini` are stripped/rejected across `normalizeWorkspacePath`, `isSafeRelativePath`, and `sanitizeFilePathsList`.
- **PoC 3 — Oversized Input & Memory Validation**:
  - Request: `POST /api/ai/chat` with `8500`-character message -> HTTP `400`.
  - Request: `POST /api/memory` with `2`-character string `"ab"` -> HTTP `400`.
- **PoC 4 — Unsafe Markdown Link Neutralization**:
  - Unit test (`src/utils/markdownParser.test.ts`): `[Click](javascript:alert(1))` renders plain text `"Click"` with no `<a>` link generated.
- **PoC 5 — HTTP Security Headers Active**:
  - `HEAD /api/health` returned `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), geolocation=()`.
