# MakeChat

[Open MakeChat](https://make-chat.vercel.app/) · [Workspace guide](docs/workspace.md) · [Apps, skills and MCP](docs/extensions.md)

MakeChat is a multi-model chat app with a project workspace. Ask a question about a file, use a connected app to bring in more context, then keep the result as an editable artifact, chart, canvas or 3D scene.

![MakeChat landing page with its original orbital animation and shortcuts for skills and connected apps](docs/landing.png)

## Try a project in five minutes

1. Open **Workspace → Projects → New project**. Name it *Launch review*, add instructions and start a project chat.
2. Paste the sample below or attach your own CSV. Ask **“Plot signups by week and explain the biggest change.”**
3. Choose **Open as artifact** on the answer, then **Save**. In **Canvas**, drag the artifact onto the board or tap it on a phone. Add a note and choose **Save canvas**.
4. Open **Apps → Skills → New skill**. Enter *Weekly review* as the name and *Summarize the trend, flag one risk and suggest a next step* as the instructions. Save, then type `/weekly-review` in chat.
5. To use a spreadsheet instead, connect Google Sheets in **Apps**, type `@` and select the app. Provide the sheet link and range. Review the requested tool action before approving it.

```csv
week,signups
May 4,84
May 11,116
May 18,102
May 25,148
Jun 1,135
Jun 8,192
```

## What you can do

| Area | Features |
| --- | --- |
| Chat | Stream replies, switch models, use voice input, search the web, attach files and branch from an earlier answer. LLM Council combines responses from several models. |
| Context | Inspect estimated context usage, pin material and manage memory. Related-chat recall and backup model routing are opt-in. |
| Workspace | Keep project instructions and reference notes with your chats. Save and edit artifacts, preview Markdown or HTML, and explore related material in **Knowledge**. |
| Canvas and 3D studio | Arrange cards by dragging or using the keyboard. Expand charts, graphs and scenes, reopen saved boards or models, and delete saved items with confirmation. |
| Generation | Create maps, diagrams, charts, documents and 3D content. Configured providers also support images, video and audio. |
| Code and research | Run JavaScript or a subset of Python in the browser. Use **Tasks** for background research with sources and **Workflows** for up to six ordered steps. |
| Collaboration | Invite project members to edit shared artifacts, canvases and workflows. Each member keeps their own chats, tasks and usage. Share individual conversations by link. |
| Apps and skills | Connect Google Workspace, GitHub, Slack, Notion, Linear and Sentry. Select an app with `@` or invoke a skill with `/`. Import plain Markdown or `SKILL.md`. Advanced settings support MCP servers and custom tools. |
| Installed app | Install from a supported browser over HTTPS. The app opens directly to chat. The service worker caches static resources and supplies an offline fallback. Chat, generation and connected services require a network connection. |

Availability depends on the selected model, provider credentials and permissions. **Temporary chat** stays out of history unless you choose **Save**. Temporary turns skip persistent uploads, memory and extension tools. Model and search providers still receive the data required to answer. Read the [workspace guide](docs/workspace.md) for sharing boundaries, job limits and context settings.

## Run locally

Use Node.js 22.12 or later, npm, and a local MongoDB instance or Atlas connection. The frontend and backend have separate npm lockfiles. Run these commands from the repository root.

```sh
npm ci --prefix Backend
npm ci --prefix Frontend
```

The backend install downloads Chrome for Puppeteer. Allow time and disk space for that step.

### Backend configuration

Create `Backend/.env`. Fill in values locally and keep this file out of Git. The AI router initializes multiple SDKs at startup, so configure their keys before testing chat.

```dotenv
PORT=8000
MONGODB_URI=mongodb://127.0.0.1:27017/ai-chat
JWT_SECRET=
FRONTEND_URL=http://localhost:5173
CONNECTOR_ENCRYPTION_KEY=

OPENROUTER_API_KEY=
GROQ_API_KEY=
GEMINI_API=
BYTEZ_API=
NVIDIA_API_KEY=

BREVO_API_KEY=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

- Generate **two independent secrets**, one for `JWT_SECRET` and one for `CONNECTOR_ENCRYPTION_KEY`. Run the following command separately for each. The connector key must be exactly 64 hexadecimal characters. Keep it stable across restarts and all instances using the same encrypted records. Back it up before deploying.
- Email verification and password resets need Brevo and a verified sender. Google sign-in uses a Google web client. Cloudinary handles persistent uploads. Background generation and backup routing use OpenRouter.
- For dedicated Google, GitHub or Slack credentials, tool policies, database connections and MCP settings, follow the [extension setup guide](docs/extensions.md).

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### Context limits and downloads

The chat meter shows estimated input, the configured window and the available reply allowance. MakeChat selects recent exchanges after budgeting for the current request, files and tools. Chat and workspace writing steps use [per-model limits](Backend/utils/contextBudget.js). A provider may stop earlier. For a smaller deployment, set `LLM_CONTEXT_TOKENS` or `LLM_OUTPUT_TOKENS` in the backend environment. Per-model settings such as `LLM_OUTPUT_TOKENS_GPT_OSS` take priority. These settings can lower the built-in ceilings.

Use **Download answer** beneath a reply to save Word, PDF, Markdown or plain text. Word and PDF exports require sign-in. Generated files are cached for 30 days. If a Word or PDF link has expired, MakeChat can rebuild the document from the saved answer. PDF printing needs Chromium on the backend. MakeChat falls back to installed Google Chrome if Puppeteer's cache is empty. To select another installation, set `PUPPETEER_EXECUTABLE_PATH`.

### Frontend configuration

Create `Frontend/.env`. Only public configuration belongs in `VITE_` variables. Set the Google client ID to the same public ID used for sign-in on the backend.

```dotenv
VITE_API_URL=http://localhost:8000
VITE_GOOGLE_CLIENT_ID=
```

Start both services from the root with `npm run dev`. Visit [localhost:5173](http://localhost:5173) and check [API health](http://localhost:8000/health) for `dbConnected: true`. The launcher reuses services already listening on ports 5173 and 8000. Restart the relevant service after editing its environment.

### Google OAuth

In [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients), edit the **Web application** client used by the relevant flow. Add each URL as a separate entry. Replace the hosted examples if you deploy under other domains.

| Setting | Local development | Hosted MakeChat |
| --- | --- | --- |
| Authorized JavaScript origin | `http://localhost:5173` | `https://make-chat.vercel.app` |
| Redirect URI for redirect-based sign-in | `http://localhost:5173/auth/google/callback` | `https://make-chat.vercel.app/auth/google/callback` |
| Redirect URI for backend connectors | `http://localhost:8000/api/extensions/oauth/callback` | `https://makechat-uf23.onrender.com/api/extensions/oauth/callback` |

With the shared Google client on localhost and `PUBLIC_API_URL` unset, Vite also handles connector returns at the local sign-in URI. Production connectors use the backend callback. If using a separate connector client, register its callback on that client. Enable the Google APIs you intend to use and add test users if the consent screen is in testing.

## Verify and deploy

| Command from the root | Purpose |
| --- | --- |
| `npm test` | Run frontend and backend Node tests |
| `npm run check` | Run tests, frontend ESLint and the production build |
| `npm run build --prefix Frontend` | Build the browser app in `Frontend/dist` |
| `npm start --prefix Backend` | Start the API and its database-backed worker |

**Backend on Render.** Set the root to `Backend`, build with `npm ci` and start with `npm start`. Set the backend variables in the hosting dashboard, including `NODE_ENV=production`, `FRONTEND_URL` and `PUBLIC_APP_URL` for the web origin, and `PUBLIC_API_URL` for the API origin. Use the port supplied by the host. Check `/health` after deployment. Background jobs pause while the service sleeps.

**Frontend on Vercel.** Set the root to `Frontend`, use the Vite preset and publish `dist`. Set `VITE_API_URL` to the HTTPS backend origin and `VITE_GOOGLE_CLIENT_ID` to the public web client ID before building. Keep the SPA rewrites and popup headers in [vercel.json](Frontend/vercel.json). Check sign-in, a saved chat, a skill and a connector after deployment.

## Where to look

- [Frontend](Frontend/src) uses React, Vite and Tailwind. Charts, code highlighting, math and 3D renderers load on demand.
- [Backend](Backend) uses Express, Mongoose and MongoDB. [Routes](Backend/routes) handle authentication, chat, AI, extensions and workspace requests. [Services](Backend/services) handle model context, OAuth, tools and jobs.
- [Frontend tests](Frontend/test) and [backend tests](Backend/test) cover the two halves of the app. Include a regression test with fixes and run `npm run check` before opening a pull request.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| History or saving returns 503 | Wait for `/health` to report a connected database. Verify the MongoDB URI and network access. |
| Apps asks for encrypted connections | Check `CONNECTOR_ENCRYPTION_KEY` on the running API service and redeploy with the correct key. |
| Google reports `redirect_uri_mismatch` | Match the URL in Google’s error details to the redirect list on the exact client ID. Check the protocol, path and trailing slash. |
| A skill will not save | Enter a name and instructions. Leave the command blank to generate it, or choose a unique command without spaces. |
| The app opens an older build | Accept the update prompt and reload. Check the deployed commit and API origin. |

Report reproducible issues in [GitHub Issues](https://github.com/PrashantTarbundiya/MakeChat/issues). Remove secrets, account details and private prompts from examples.

## License

MIT
