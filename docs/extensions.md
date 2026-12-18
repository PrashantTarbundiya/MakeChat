# MakeChat extensions and 3D previews

## Try a local tool without a third-party account

1. Start the backend and frontend in separate terminals with `npm run dev` in each project directory. Use a development MongoDB instance. Set `VITE_API_URL=http://localhost:8000` in the frontend's local environment for this test and restart Vite. A browser pointed at the Render URL will use the deployed backend.
2. Sign in, then open **Apps → Advanced → Studio** and create a server. Name it Calculator and choose **Add JS transform**. Set its action name to `double` and its code to `return { result: input.x * 2 };`. Use the input schema below. A transform needs no base URL.
3. Save. Under **Test saved action**, choose `double`, enter `{"x":21}` and confirm. Expect `{"result":42}`. Tests run the saved configuration and can cause real writes when used with external services.
4. Enable the source, save, then select it in chat. With a configured tool-capable model, ask it to double 21 using Calculator. Review the proposed input before approving. Check **Activity** for the outcome.

```json
{
  "type": "object",
  "properties": { "x": { "type": "number" } },
  "required": ["x"],
  "additionalProperties": false
}
```

## Connect an app

Open **Apps** in the sidebar or next to the message field. Choose the service logo and select **Connect**. Review the requested permissions in the provider window and return to the original MakeChat tab. Leave that tab open while signing in. The directory refreshes after sign-in. Type `@` and choose an app to pin it to your chat. New connections ask before each tool call.

**Manage** offers tool settings, reconnect and disconnect. Disconnect removes the local connection. To revoke the external grant as well, remove MakeChat from the provider's authorized apps. If discovery fails after sign-in, select **Sync tools** to retry. GitHub and Slack also offer **Use token**. Manual servers and Studio are under **Advanced**.

- [Notion](https://www.notion.com/help/notion-mcp), [Linear](https://linear.app/docs/mcp) and [Sentry](https://mcp.sentry.dev/) use their hosted MCP services and register an OAuth client during sign-in. Provider policies may restrict access. Sentry requests organization and dashboard read scopes.
- Gmail, Drive, Calendar, Docs, Sheets, Slides and Tasks can be connected separately. Google Workspace keeps its original combined Drive, Gmail and Calendar tools.
- Set `PUBLIC_APP_URL` to the frontend origin and `PUBLIC_API_URL` to the backend origin. Keep `/connection.html` available as a static file on the frontend. Only explicitly configured frontend origins and local Vite origins outside production are accepted for the return. For local development register `http://localhost:8000/api/extensions/oauth/callback` if accepted by the provider. Some providers require HTTPS.
- Provider logos come from [SVG Logos](https://github.com/gilbarbara/logos) and Google. They identify the respective services.

## Enable direct sign-in

Add these credentials to the **backend environment** only. Keep secrets out of the frontend, chat, and source control. Restart the API after changing the environment. The Apps directory shows **Connect** for configured services. **Use token** is optional for GitHub and Slack.

For the hosted app, register `https://makechat-uf23.onrender.com/api/extensions/oauth/callback`. When testing locally, ensure the callback goes to the same backend that started the sign-in.

| Provider | Backend variables | Setup |
| --- | --- | --- |
| [GitHub OAuth app](https://github.com/settings/applications/new) | `CONNECTOR_GITHUB_CLIENT_ID` and `CONNECTOR_GITHUB_CLIENT_SECRET` | Enter the MakeChat frontend homepage and backend callback. Use a separate development app for a different callback. The connector requests `repo` access for its repository tools. |
| [Slack app](https://api.slack.com/apps) | `CONNECTOR_SLACK_CLIENT_ID` and `CONNECTOR_SLACK_CLIENT_SECRET` | Under OAuth & Permissions add the HTTPS redirect URL and user token scopes `channels:read`, `channels:history`, `search:read` and `chat:write`. For local testing use a secure URL pointing to this API and set `PUBLIC_API_URL` accordingly. |
| [Google web client](https://console.cloud.google.com/apis/credentials) | `CONNECTOR_GOOGLE_CLIENT_ID` and `CONNECTOR_GOOGLE_CLIENT_SECRET` | If both are absent the server uses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Add the callback to Authorized redirect URIs, configure consent and enable the APIs you intend to use. |

When the local Apps directory uses the same Google client as login, the development server at `http://localhost:5173` uses `http://localhost:5173/auth/google/callback` for both. Vite sends only connector returns to the extension handler. Keep the API on port 8000 and leave `PUBLIC_API_URL` unset for this setup. A dedicated connector client or explicit public API URL uses the backend callback.

For Google error `redirect_uri_mismatch`, open [Google Auth Platform clients](https://console.cloud.google.com/auth/clients), select the Web application client used by the backend, and add the exact URL under **Authorized redirect URIs**. Keep existing login URLs. Register `https://makechat-uf23.onrender.com/api/extensions/oauth/callback` for the hosted API. Save and start a new connection from Apps.

The Google client supports these independent grants. Sign-in to MakeChat alone grants no access to these services.

| App | Google API | Requested scopes | Example |
| --- | --- | --- | --- |
| Gmail | Gmail | `gmail.readonly`, `gmail.compose` | Find email from a sender and draft a reply. |
| Google Drive | Drive | `drive.readonly` | Find files and export a Google Doc as text. |
| Google Calendar | Calendar | `calendar.events` | List and create events on the primary calendar. |
| Google Docs | Docs | `documents.readonly` | Summarize a document by ID. |
| Google Sheets | Sheets | `spreadsheets.readonly` | Compare values in `Sheet1!A1:D20` by spreadsheet ID. |
| Google Slides | Slides | `presentations.readonly` | Summarize the slide text of a presentation by ID. |
| Google Tasks | Tasks | `tasks` | List tasks or create a follow-up in a task list. |

## Using the hub

- **Skills** supports `/summarize`, `/review` and `/release-notes`, custom instructions, variables, reference documents, bindings, previews and five previous revisions. Use a slash command, a chat pin or a default. Trigger hints help discovery. Imported `SKILL.md` files start without bindings or automatic activation.
- **Connectors** includes GitHub, Google Workspace, Notion, Slack and Linear. For custom services, use REST, OpenAPI 3, a signed webhook, a GraphQL operation or an approved database profile. OpenAPI import handles a subset of parameter and JSON body schemas. Inspect imported operations before use. Webhooks sign the exact JSON bytes with a hexadecimal HMAC-SHA256 in `X-MakeChat-Signature` when a signing key is set.
- **MCP servers** accepts remote Streamable HTTP, SSE and `mcp.json` imports. Save, authorize if necessary, then sync to discover tools, prompts and resources. Use `/` for prompts and `@` for resources. Remote OAuth discovery requires compatible metadata, PKCE and dynamic registration. Manual endpoint settings are available.
- **Studio** can combine HTTP actions, isolated JSON transforms, static resources and parameterized prompts. Transform code has no network or Node bindings. Put HTTP requests in separate declarative actions. Only intentionally public-to-token-holder content belongs on an exposed server.
- **Activity** lists the 100 most recent events. MongoDB TTL indexes expire execution metadata after seven days. Verify the TTL indexes exist if automatic index creation is disabled.

## Backend configuration

Keep all credentials in the backend environment. Never put a secret in a `VITE_` variable, ordinary URL, skill, tool description, schema or resource. Review exported blueprints manually for private text. Dedicated credential fields are excluded.

| Setting | Purpose |
| --- | --- |
| `JWT_SECRET` | Required for signed-in APIs. Use the existing deployment secret. |
| `CONNECTOR_ENCRYPTION_KEY` | A separate 64-character hex string encoding 32 random bytes. Generate once per environment, store in a secret manager, back it up and use the same key on every replica. Changing it without migrating records makes stored credentials unreadable. |
| `PUBLIC_API_URL` | Public backend origin. Defaults to `https://makechat-uf23.onrender.com`. For local OAuth set the local origin and register that callback with the provider. |
| `PUBLIC_APP_URL` | Extra browser origin allowed at the hosted MCP endpoint. Set to the frontend origin if using a custom domain. |
| `FRONTEND_URL` | Additional comma-separated allowed frontend origins. The production Vercel origin is already included. |
| `CONNECTOR_GITHUB_CLIENT_ID` and `CONNECTOR_GITHUB_CLIENT_SECRET` | Configure each provider used for OAuth. Replace `GITHUB` with `GOOGLE`, `SLACK`, `NOTION` or `LINEAR`. Google sign-in alone grants no Workspace access. |

Register `https://makechat-uf23.onrender.com/api/extensions/oauth/callback` with production OAuth apps. Check provider scopes and account permissions before authorizing. Set the production frontend's `VITE_API_URL` to `https://makechat-uf23.onrender.com`. The existing MongoDB and model provider settings are still required.

**Optional operator profiles**

- `MAKECHAT_DATABASES` is a JSON map of aliases to objects with `owner` (MakeChat user ID), `driver` (`postgres`, `mysql` or `mongo`) and `uri`. Use a read-only database account with access only to permitted data. The builder accepts the alias. Only table listing, schema inspection and generated reads of up to 100 rows are available. Remove the saved connector as well as the profile when deprovisioning access.
- Local stdio requires `ENABLE_LOCAL_STDIO_MCP=true` outside production and `MAKECHAT_STDIO_PROFILES` mapping each alias to `owner`, an approved `command`, fixed `args` and optional `env`. Processes close after each operation. Keep this disabled on shared instances.
- Keep `ALLOW_PRIVATE_MCP_URLS` unset. The development-only override permits private addresses and HTTP for isolated fixtures.

## Consent, privacy and limits

The backend uses the verified bearer identity. Source pins and skill bindings can make a tool available even when general tool discovery is off. Disable individual tools or remove the source to block use. The default policy asks before every call. `ask_write` skips confirmation for classified reads. A chat-wide grant applies only to that tool and source revision. Revoke grants from the chat controls.

The planner chooses from up to 15 tools and runs at most five rounds. Approval pauses expire in ten minutes and can be consumed once. Edited source revisions invalidate old calls. Large attachments can exceed the encrypted continuation limit. Tool results and skill references can enter model context. Limit access accordingly. Media generation skips the tool loop.

A hosted server starts private. Enable the server and explicitly expose its endpoint to obtain a token. Use the displayed URL at `POST /api/mcp/hosted/<id>` with `Authorization: Bearer <token>`. Only enabled reads, resources and prompts are exposed. Copy the token immediately. Revoke it or save edits to invalidate it. Standalone GET streaming is unsupported.

## Verification and 3D troubleshooting

Run `node --test Backend/test/*.test.js Frontend/test/*.test.js` at the repository root. Run `npm run build` from Frontend. Local tests use mock provider responses and local endpoints. Before rollout, test the chosen providers, OAuth redirects, DB profiles and MCP clients with staging accounts.

For a 3D prompt, progress starts on submit. The HTML preview waits for the response to finish. A completed import map by itself cannot draw a scene. A missing script ending offers regeneration. A failed preview or a 20-second wait without a canvas offers retry. Check browser WebGL support and access to the model's script hosts if a complete scene still fails. Canvas detection confirms creation of a drawing surface only. It cannot verify the generated art or camera position.
