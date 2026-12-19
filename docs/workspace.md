# MakeChat workspace

Sign in and open **Workspace** in the chat header. On a phone, tap the split-panel icon. Use the selector at the top to switch between **Personal** and a project. Save work before switching tools, changing projects or closing the panel.

## 1. Manage conversation context

Open the gauge beside Workspace. Its percentage estimates how much of the available input space the last request used, after reserving space for an answer. The estimate varies by model. A long conversation keeps its saved messages even when only some reach the model.

- MakeChat extracts decisions and relevant passages from older turns. It ranks saved facts using local concept matching, synonyms and words that occur together. This is a lightweight retrieval method and can miss paraphrases.
- **Recall related personal chats** optionally searches recent questions from up to 24 other personal chats. It excludes project chats. Project chats use their own notes and instructions.
- **Allow a backup text model** makes one attempt through OpenRouter if an ordinary text request fails before the response starts. Enabling this can send the request and selected context to another provider. It does not replay tools. Media, image inputs and council requests have separate handling.
- Both options start disabled. They apply to this session.

## 2. Organize a project

1. Choose **Projects** and **New project**. Add a name, instructions and reference notes. You can import a text, Markdown, CSV or JSON file into the notes.
2. Choose **Save project**, then **Start chat**. Your project chats appear under **My chats**.
3. On an assistant reply, use **Branch from here** to continue in a separate chat. The branch copies visible messages through that reply without copying tool approvals or alternative answer versions.
4. Use **Open as artifact** to edit a reply or its visual block or first fenced code block. Choose **Preview** for Markdown or static HTML. Use **Save** to keep the artifact in the selected space.

Drag the sidebar edge to resize it on desktop. Double-click to reset. With the divider focused, use the arrow keys to resize or Enter to reset. MakeChat remembers the width in this browser.

Use **Projects** in the sidebar to open a project, choose **+** to create one or use the compose icon next to a project to start a chat there. Open a conversation’s **…** menu for **Pin chat** or **Move to project**. Moving a chat keeps it private. Choose **No project** to move it back to personal history.

Choose the ghost icon at the far right of the header to start **Temporary chat**. You can also open it from Projects. It skips automatic chat saves, persistent uploads, memory, extension tools and per-chat usage metrics. After a reply finishes, **Save** stores the transcript as a regular chat in history. It does not upload the original attachments. **End** discards the conversation after confirmation. Model providers and any search services used still receive the necessary request data.

## 3. Run tasks and code

**Tasks** runs a draft and review in the background. With deep research enabled, MakeChat first searches for evidence, deduplicates links and tries to read up to five pages per search step. The result distinguishes pages from snippets. Open a task for progress, cancellation, results and sources. Verify the cited material before relying on a report.

**Code** runs JavaScript or Skulpt Python after you press **Run**. Use console.log or print to see output. The browser worker has a short time limit. Skulpt supports a subset of Python and its standard library. It does not provide a full Python installation.

## 4. Work visually

- **3D studio** opens a library of saved scenes. Pick a scene or use **New scene** to start from one box. Edit up to 100 shapes, then choose **Save scene**. HTML scenes run in a sandbox. Use **Source** to edit HTML or molecule data. The expand button opens a separate full-screen preview.
- **Canvas** accepts dragged artifacts, selected text and text files. On touchscreens, tap an artifact to add it. Drag a title or focus it and use the arrow keys. Drag the background to pan, use **Fit all** to find all cards, and choose **Save canvas** to keep positions and content. Snapshots are independent copies. Each board holds up to 50 cards and 400,000 serialized characters. Large additions are rejected without cutting off their data. After three inline 3D previews, use the full-screen button to open more models.
- **Visual previews** support geometry, molecules, Three.js HTML, Mermaid, ECharts and knowledge graphs. Use the expand button on a card or the Workspace header. Escape returns to the previous view.
- **Delete** asks for confirmation. Your files and the files in projects you own can be removed. Deleting a project removes its instructions and sharing, then returns chats and files to each owner's personal library. Deleting an active task stops it and removes the result. Removing a card changes the board only. Save the board to keep that change.
- **Brain** connects recent chats, artifacts and personal memories by shared terms. Choose a topic or select a connected node to explore its source. A project graph excludes personal memories and other members’ private conversations.

## 5. Automate and collaborate

**Flows** runs up to six ordered steps. Start with web search, then draft, then review. You can choose a model per generation step or add a sandboxed JavaScript transformation. The transformation receives input.prompt and input.previous and should return a JSON-compatible value. Drag steps or use the arrows. Save the workflow, then provide a task input and select **Run workflow**. Results appear in **Tasks**.

**Team** lets a project owner create a single-use invitation code valid for 24 hours. Share it privately. The recipient enters the code under **Join with a code**. Members can read project instructions and notes and edit project artifacts, canvases and flows. Each member’s chats, tasks and usage remain private. If two people save the same item, the second save reports a conflict. Copy your changes before reopening the newer version. Collaboration uses saved versions, without live simultaneous typing.

**Usage** shows new text requests, approximate token counts, response time, failures, backup runs and background jobs for 7, 30 or 90 days. These are application estimates. They exclude temporary chats and do not separately measure each council member or tool-planning call.

## Running the app

The existing MongoDB connection stores projects, artifacts, jobs and metrics. The job worker runs in the backend process while MongoDB is connected. A sleeping host pauses processing. Each process claims one job at a time and jobs have a three-minute execution limit. Background model steps and backup routing require the backend’s OPENROUTER_API_KEY. Search and page availability depend on external services.

Use the updated frontend lockfile when installing dependencies. The Python runtime loads on demand. No separate queue service or embeddings API is required.
