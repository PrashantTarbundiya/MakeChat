# MakeChat state machines and performance

The main failure mode was ambiguous ownership. A conversation could keep streaming after navigation, while Stop, partial text, and save effects still belonged to the visible page. Each generation now owns its controller, messages, and parser. The route chooses which generation to display.

## What changed

| Initial JavaScript | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Landing page | 4,636,358 B | 445,472 B | 90.4% |
| Chat route | 4,636,358 B | 1,297,354 B | 72.0% |

Measured on this checkout with Vite production builds using `npm run build -- --manifest` in `Frontend`. Sum the entry file and the route's recursively imported static JavaScript once per file. Exclude CSS, fonts, external scripts, and deferred renderers. These numbers measure downloaded code before compression. They do not measure latency or simultaneous users. Charts, Three.js, Mermaid, video, and syntax highlighting load when their renderer is used.

- The active reply publishes at most one scheduled update per 50 ms. Resume and completion can update immediately. Background jobs keep accumulating text without rerendering the conversation. A synthetic 10,000-event burst produced one scheduled notification and retained the final text.
- Generation requests carry the full visible conversation as role/content pairs. Versions and reasoning stay out of the model request. Saving still preserves both. Kimi and Muse now send only each new delta. The provider relay waits for a slow HTTP writer to drain.
- The sidebar requests 40 records and uses the last timestamp and ID as its next cursor. Search runs after 250 ms of inactivity across the user's titles. A request with no query parameters retains the legacy array response. The client no longer caches full transcripts in local storage.
- Updating an existing chat uses one owner-scoped database operation. The UI requests only a summary back. Opening a chat does not write it or replace its title. The save queue combines superseded writes separately for each chat.
- File upload retries are bounded and cancellable. The AI endpoint consumes the original bytes without uploading them again to Cloudinary. Leaving the landing page cancels its animation frame.

## How to read the inventory

The rows group related application-owned transitions. A row can include parallel dimensions, such as theme and zoom. Simple field values, continuously varying coordinates, static components, and internal state of third-party libraries are excluded. Paths below are relative to `Frontend/src` or `Backend`. **Changed** marks the paths revised in this pass. Other rows document existing behavior. The graph covered tracked source. Direct inspection and executable tests also covered new files missing from its index.

### Session, access and routes

| Workflow and owner | Transitions and conditions |
| --- | --- |
| **Changed** Session bootstrap · `main.jsx` | Restore a stored user with a token or start signed out. Invalid stored JSON falls back to signed out. Private routes redirect to login. Signed-in users leave auth screens for chat. Shared URLs support guest viewing. |
| Credentials · `pages/Login.jsx` and `routes/auth.js` | Editing → submitting → session stored or error. A successful login updates the root user. Logout clears identity and redirects. Protected request failures can also end a session. |
| Google sign-in · `Login.jsx`, `Signup.jsx` and `GoogleCallback.jsx` | Popup → credential → backend lookup → link, create or reuse account → signed in or failure. The separate callback page redirects to login. |
| Signup · `pages/Signup.jsx` | Details → requesting code → entering code → submit → signed in or retry. Back returns to details. |
| Recovery · `pages/ForgotPassword.jsx` | Request → code input → verified → new password and confirmation → login. Resend restarts a 105-second countdown and resets the displayed attempts. |
| **Changed** OTP lifecycle · `routes/auth.js` and `models/OTP.js` | Missing → issued → wrong attempt, verified for recovery, or consumed on signup. Reset requires verification and consumes the code. Three failures block further attempts. Replacement, invalidation and the five-minute TTL remove records. Added an email index. |
| **Changed** Request limits · `routes/auth.js` and `models/RateLimit.js` | Allowed → cooldown or daily cap → eligible as time passes. Signup and recovery have separate counters. Login and signup also have in-process IP windows. Added an email/type/time index. |
| **Changed** Route loading · `main.jsx` and `useConversation.js` | Route → lazy bundle pending → mounted. Chat routes select empty draft, owned ID, or share token. Selection → local running/pending snapshot or fetch → ready. Cleanup aborts stale reads. A failed read leaves the failed conversation. |
| Page tracking · `components/GoogleAnalytics.jsx` | Location changes → report page if the analytics function is available, otherwise skip. |

### Chat, history and editor

| Workflow and owner | Transitions and conditions |
| --- | --- |
| **Changed** Generation · `useConversation.js` and `utils/generation.js` | No job → preparing → streaming → completed, stopped or failed → released. Preparation can also stop or fail. Repeated submits for the same key are ignored. Creating or forking adopts the returned ID before streaming. Terminal jobs cannot transition again. |
| **Changed** Visibility and Stop · `App.jsx` and `useConversation.js` | Foreground ⇄ background by route selection. Return restores the latest snapshot. Stop targets only the visible job. A partial reply gets a stopped marker. Discarding a deleted job prevents a late result from being saved. Leaving a draft cancels preparation. |
| **Changed** Shared conversation · `routes/chat.js` and `useConversation.js` | Private → token issued or reused → public read. First authenticated generation forks a copy and switches to its owned URL. A failed fork cannot update the source. Sharing chooses native share or clipboard. |
| **Changed** Send and edit · `App.jsx` and `components/EditMessage.jsx` | Viewing → editing → cancel or save. Removing an attachment changes the draft and can request remote deletion. Save keeps only the prefix before the edited question, then appends the revised question once. |
| **Changed** Regeneration and versions · `utils/generation.js` | Last question/answer pair → temporarily remove the answer → append new version and select it. Failed or empty regeneration restores the original. A version change swaps displayed content and schedules a write for owned chats. |
| **Changed** Persistence · `utils/saveQueue.js` and `utils/chatRequests.js` | Initial creation → ID assigned. Later changes → saving → saved or error. While saving, retain only the newest pending snapshot per ID. Closing the page attempts a best-effort incomplete checkpoint for streaming jobs. |
| **Changed** History and search · `components/useChatHistory.js` and `utils/chatHistory.js` on the server | Idle → loading → ready, empty or failed. A cursor requests more and duplicate IDs are filtered. Input changes cancel stale reads. Retry restarts the query. New successful writes refresh the first page. |
| **Changed** Chat mutations · `components/Sidebar.jsx` and `routes/chat.js` | Row menu → rename draft or delete confirmation → optimistic change → server success or reload after error. Delete attempts attachment cleanup before removing the record. Cancelling returns to the list. |
| Navigation controls · `Header.jsx`, `Sidebar.jsx`, `ModelsModal.jsx` and `QueryOutline.jsx` | Sidebar, search and model picker open/close. Selecting a model can reset the draft or inject a template. Hover expands the question outline. Selecting a question scrolls and temporarily highlights it. |
| Copy feedback · `App.jsx` and `MessageBubble.jsx` | Idle → copy message or code → temporary feedback for the selected index → timer clears it. |

### Input, network and model execution

| Workflow and owner | Transitions and conditions |
| --- | --- |
| **Changed** Composer · `components/ui/ai-prompt-box.jsx` | Empty ⇄ text or files → submit → cleared. Enter sends, Shift+Enter inserts a line. Recording and generation block submit. Model dropdown opens, selects or dismisses. |
| **Changed** Prompt intent · `ai-prompt-box.jsx` and `utils/generation.js` | Normal ⇄ search, think or canvas. Only one is selected. Existing tags take precedence over automatic keyword detection. Regeneration rebuilds the original mode tag. |
| **Changed** Attachments · `ai-prompt-box.jsx` and `utils/chatRequests.js` | Pick, paste or drop → type/size/count check → preview or reject → remove, inspect or submit. First file uploads with bounded retries. Failed image upload stops the send. A document may continue for direct parsing. |
| **Changed** Voice · `useVoiceRecording` in `ai-prompt-box.jsx` | Idle → requesting permission → recording → transcribing → text or idle. Cancel while waiting invalidates the session. Stop releases tracks before transcription. Unmount aborts pending work. |
| **Changed** Network retries · `utils/apiFetch.js` | Cold → one shared health probe → settled. A request can succeed, fail, back off on network or 502/503/504 responses, or abort during the delay. Initial creation and fork avoid automatic retries. |
| **Changed** Event decoding · `utils/generation.js` | Read bytes → buffer incomplete UTF-8 and lines → parse event → append delta or replace media placeholder → DONE. Malformed JSON or early EOF fails the generation. |
| **Changed** Reasoning · `createReply` | Visible text ⇄ inline thinking by split opening/closing markers. Separate reasoning events accumulate independently. An incomplete closing block stays in reasoning. Finalization removes numeric progress markers. |
| **Changed** File ingestion · `routes/ai.js` | Multipart request → inspect first file → image input or PDF, DOCX or text extraction → model context or fallback. The separate upload endpoint owns cloud storage. |
| Enrichment · `routes/ai.js` and `utils/webSearch.js` | Prompt → explicit or inferred live search, research, diagram, map, 3D, canvas or file instructions. Financial lookup can fall through to general search. Missing results allow generation to continue. Add memory and history when available. |
| **Changed** Provider routing · `routes/ai.js` and `utils/providerStream.js` | Select provider → stream, synthesize media or report error → optional postprocessing → DONE. NVIDIA and council synthesis relay deltas with backpressure. Disconnect aborts direct fetches. SDK loops check for disconnection between chunks. |
| **Changed** Council · `routes/ai.js` | Initial opinions → debate based on collected opinions → chairman synthesis → end. Some unavailable providers become status text. This branch returns before ordinary postprocessing. |
| Media · `routes/ai.js` | Image, video or speech selected → optional loader → provider result → media markup. Speech accumulates encoded audio. The client replaces provisional output on final markup. |
| Server lifetime · `server.js` and `config/db.js` | Start → connect pending → connected, error or disconnected. The HTTP listener can run while MongoDB is unavailable. Health reports connection state separately. |

### Rendering, files and preferences

| Workflow and owner | Transitions and conditions |
| --- | --- |
| **Changed** Rich replies · `MessageBubble.jsx` | Raw content → extract thinking, search, media and download markers → Markdown, math, code or structured renderer. Deferred renderers show a loading fallback. Code and image actions can copy or download content. |
| Thinking and search · `ThinkingView.jsx` and `SearchView.jsx` | Streaming → finished. Live thinking starts expanded and collapses on completion. The viewer can reopen it. Search switches its progress presentation when finished. |
| Canvas · `CanvasView.jsx` | Code ⇄ preview when supported. Entering preview or changing code replaces iframe content. |
| **Changed** Map · `LocationMap` in `MessageBubble.jsx` | Invalid JSON → error. Valid data → optional geocode → resolved point or supplied coordinates → markers. A new configuration remounts the map and invalidates old results. |
| **Changed** Diagram · `MermaidDiagram` | Load renderer → render → sanitized retry → SVG or error. A newer render supersedes a stale result. Theme changes rerender. Fullscreen supports pan, zoom, reset and export. |
| **Changed** Charts and tables · `MessageBubble.jsx` and `Charts.jsx` | Parse → normalize → render or repair via editor or new prompt. Chart view may wait for a map and can enter an error fallback. Graph nodes expand once until reset. Fullscreen, panning and theme are independent. CSV can parse, paginate and export. |
| 3D · `ThreeView.jsx` | Inspect content → expert iframe, structured scene or fallback. Inline ⇄ fullscreen. Rotation and camera reset are controlled separately for the two renderers. |
| File generation · `routes/ai.js` and `utils/fileGenerator.js` | Detect file intent → generate text → announce file work → convert to a buffer → validate and encode → persist → emit download metadata or error. PDF conversion opens and closes a browser. |
| Storage · `routes/upload.js` and `models/FileDownload.js` | Upload → stored URL or error. Delete retries on failure. Stored download → available → expired or missing. Download checks data before decoding. Proxy retrieval may retry through a signed Cloudinary URL. |
| Client download · `FileDownloadButton.jsx` | Ready → resolving URL, data URI or local content → preview, download or fallback → delayed reset. Concurrent clicks are ignored. Temporary object URLs are revoked. |
| Settings and memory · `Settings.jsx` and `routes/memory.js` | Closed ⇄ open → memory or usage tab. Fetch or initialize memory → add, remove, change preferences or confirm clear → refresh. A matching chat instruction can also append memory. |
| Usage · `routes/ai.js`, `models/UsageStats.js` and `routes/usage.js` | Eligible completion → increment total and per-model count, update last-used date → read in settings. A tracking failure does not block the answer. |
| **Changed** Landing interactions · `components/landing` | Navbar crosses the scroll threshold. Mobile menu opens or closes. FAQ toggles one answer. Pointer motion drives spotlight and card effects. Scroll animation starts on mount and is cancelled on cleanup. |

## Verification and remaining limits

From the repository root, run `node --test Frontend/test/generation.test.js Backend/test/chat.test.js`. The 11 tests cover event fragmentation, stream termination, provider backpressure, reasoning, media, independent jobs, version recovery, batching, context projection, write ordering, cursor boundaries and literal search. Production build, lint on changed frontend files, backend syntax checks and whitespace checks passed.

An isolated Chrome run with simulated APIs and audio exercised pagination and search, read-only navigation, simultaneous streams, stopping one job, regeneration, voice transcription and track release, new chat creation, shared forks and editing an earlier question. No production data or model calls were used.

1. **Deployment** — The frontend at `https://make-chat.vercel.app` uses `https://makechat-uf23.onrender.com` as its production API default. A configured `VITE_API_URL` overrides that default at build time. The backend already allows this Vercel origin. Deploy the backend before the frontend. Verify the new chat, OTP and rate-limit indexes exist in MongoDB, particularly if automatic indexing is disabled.
2. **Long conversations** — Messages and answer versions still live together in one document. A save replaces the message array and the browser renders the loaded history. For much longer threads, store turns separately, page them and virtualize the viewport. Model context still grows with visible history.
3. **Large archives** — Cursor pages bound the result size. Literal substring search may still scan many of one user's titles. Check query plans with representative data. Unpaginated legacy requests can still fetch the full list.
4. **Durability** — Background jobs and the write queue live in one tab. A refresh, a failed save, or an oversized unload request can lose unsaved work. Two tabs can overwrite each other. Durable jobs and revision-checked writes would address those cases.
5. **Capacity** — Heavy renderer chunks remain large on first use. File processing still buffers in memory and PDF generation launches a browser per job. The composer accepts several files while the AI handler reads only the first. Cancellation cannot guarantee that an external provider stops work already accepted. No live load test, database latency measurement or capacity claim is included.
