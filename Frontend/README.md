# MakeChat frontend

The React and Vite app includes multi-model chat, app connectors, reusable skills and a project workspace. Start with the [project README](../README.md) for the full setup and a sample project.

## Local development

Run `npm ci` in this folder. Create `.env` with `VITE_API_URL=http://localhost:8000` and, for Google sign-in, `VITE_GOOGLE_CLIENT_ID`. Keep private credentials on the backend.

Run `npm run dev` here if the API is already running. To launch both services, use `npm run dev` from the repository root after installing the backend dependencies. Open [localhost:5173](http://localhost:5173).

## Verify the frontend

- `npm run lint` checks JavaScript and JSX.
- `npm run build` writes the production site to `dist`. Run `npm run preview` to inspect that build.
- Run `npm run check` at the repository root for both test suites, lint and a production build.

## Find a feature

| Feature | Entry point |
| --- | --- |
| Landing page and interactive signup chart | [LandingPage.jsx](src/pages/LandingPage.jsx) and [landing components](src/components/landing) |
| Chat and streaming responses | [App.jsx](src/App.jsx) and [useConversation.js](src/useConversation.js) |
| Apps, skills and MCP | [ExtensionsModal.jsx](src/components/ExtensionsModal.jsx) and [extension guide](../docs/extensions.md) |
| Projects, artifacts, canvas and 3D studio | [Workspace.jsx](src/components/Workspace.jsx) and [workspace guide](../docs/workspace.md) |
| Installation, updates and offline fallback | [pwa.js](src/utils/pwa.js), [manifest](public/manifest.webmanifest) and [service worker](public/sw.js) |

For deployment, set the web app’s API origin before building. See [Google callback settings](../README.md#google-oauth) and [deployment instructions](../README.md#verify-and-deploy).
