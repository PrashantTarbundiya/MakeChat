// Built-in actions have fixed origins, methods and approval classifications.
export function schema(spec = {}) {
  const properties = {},
    required = [];
  for (const [key, raw] of Object.entries(spec)) {
    const [type, optional] = raw.split('?');
    properties[key] = { type };
    if (optional === undefined) required.push(key);
  }
  return { type: 'object', properties, required, additionalProperties: false };
}
function action(name, path, spec, method = 'GET', extra = {}) {
  return {
    name,
    description: name.replaceAll('_', ' '),
    path,
    method,
    inputSchema: schema(spec),
    readOnly: method === 'GET',
    ...extra,
  };
}
const repo = { owner: 'string', repo: 'string' };
const issue = { ...repo, number: 'integer' };
const id = { id: 'string' };
function linear(name, spec, query, readOnly) {
  return action(name, '/graphql', spec, 'POST', { query, readOnly });
}

// Each app exposes only the tools covered by its own consent.
function googleApp(name, scopes, actions, url = 'https://www.googleapis.com') {
  return { name, scopes, actions, url, auth: 'bearer' };
}
const drive = [
  action('search_drive', '/drive/v3/files', { q: 'string' }),
  action('read_doc', '/drive/v3/files/{id}/export', id),
];
const mail = [
  action('search_gmail', '/gmail/v1/users/me/messages', { q: 'string' }),
  action('read_mail', '/gmail/v1/users/me/messages/{id}', id),
  ...['draft_email', 'send_email'].map((name) =>
    action(
      name,
      name === 'draft_email' ? '/gmail/v1/users/me/drafts' : '/gmail/v1/users/me/messages/send',
      { to: 'string', subject: 'string', body: 'string' },
      'POST',
    ),
  ),
];
const calendar = [
  action('list_events', '/calendar/v3/calendars/primary/events', {
    timeMin: 'string?',
    timeMax: 'string?',
  }),
  action(
    'create_event',
    '/calendar/v3/calendars/primary/events',
    { summary: 'string', start: 'object', end: 'object' },
    'POST',
  ),
];
export const googleServices = {
  google: googleApp('Google Workspace', 'drive.readonly gmail.readonly gmail.compose calendar.events', [
    ...drive,
    ...mail,
    ...calendar,
  ]),
  gmail: googleApp('Gmail', 'gmail.readonly gmail.compose', mail, 'https://gmail.googleapis.com'),
  drive: googleApp('Google Drive', 'drive.readonly', drive),
  calendar: googleApp('Google Calendar', 'calendar.events', calendar),
  docs: googleApp(
    'Google Docs',
    'documents.readonly',
    [
      action('read_document', '/v1/documents/{documentId}', { documentId: 'string' }, 'GET', {
        description: 'Read a Google Doc by document ID from its URL.',
      }),
    ],
    'https://docs.googleapis.com',
  ),
  sheets: googleApp(
    'Google Sheets',
    'spreadsheets.readonly',
    [
      action(
        'read_cells',
        '/v4/spreadsheets/{spreadsheetId}/values/{range}',
        { spreadsheetId: 'string', range: 'string' },
        'GET',
        { description: 'Read a Google Sheets range in A1 notation, for example Sheet1!A1:D20.' },
      ),
    ],
    'https://sheets.googleapis.com',
  ),
  slides: googleApp(
    'Google Slides',
    'presentations.readonly',
    [
      action('read_presentation', '/v1/presentations/{presentationId}', { presentationId: 'string' }, 'GET', {
        description: 'Read the slide text of a Google presentation by ID from its URL.',
      }),
    ],
    'https://slides.googleapis.com',
  ),
  tasks: googleApp(
    'Google Tasks',
    'tasks',
    [
      action('list_task_lists', '/tasks/v1/users/@me/lists', {}),
      action('list_tasks', '/tasks/v1/lists/{tasklist}/tasks', {
        tasklist: 'string',
        showCompleted: 'boolean?',
      }),
      action(
        'create_task',
        '/tasks/v1/lists/{tasklist}/tasks',
        { tasklist: 'string', title: 'string', notes: 'string?', due: 'string?' },
        'POST',
      ),
    ],
    'https://tasks.googleapis.com',
  ),
};

export const providers = {
  github: {
    url: 'https://api.github.com',
    auth: 'bearer',
    actions: [
      action('search_repos', '/search/repositories', { q: 'string' }),
      action('read_file', '/repos/{owner}/{repo}/contents/{path}', {
        ...repo,
        path: 'string',
        ref: 'string?',
      }),
      action('read_pr_diff', '/repos/{owner}/{repo}/pulls/{number}', issue, 'GET', {
        accept: 'application/vnd.github.diff',
      }),
      action('list_issues', '/repos/{owner}/{repo}/issues', repo),
      action('list_prs', '/repos/{owner}/{repo}/pulls', repo),
      action(
        'comment',
        '/repos/{owner}/{repo}/issues/{number}/comments',
        { ...issue, body: 'string' },
        'POST',
      ),
      action(
        'create_issue',
        '/repos/{owner}/{repo}/issues',
        { ...repo, title: 'string', body: 'string?' },
        'POST',
      ),
      action(
        'create_pr',
        '/repos/{owner}/{repo}/pulls',
        { ...repo, title: 'string', head: 'string', base: 'string', body: 'string?' },
        'POST',
      ),
    ],
  },
  ...googleServices,
  notion: {
    url: 'https://api.notion.com/v1',
    auth: 'bearer',
    actions: [
      action('search_pages', '/search', { query: 'string' }, 'POST', { readOnly: true }),
      action('read_blocks', '/blocks/{id}/children', id),
      action('append_blocks', '/blocks/{id}/children', { ...id, children: 'array' }, 'PATCH'),
      action('create_page', '/pages', { parent: 'object', properties: 'object', children: 'array?' }, 'POST'),
    ],
  },
  slack: {
    url: 'https://slack.com/api',
    auth: 'bearer',
    actions: [
      action('list_channels', '/conversations.list', { types: 'string?' }),
      action('search_messages', '/search.messages', { query: 'string' }),
      action('read_channel', '/conversations.history', { channel: 'string' }),
      action('post_message', '/chat.postMessage', { channel: 'string', text: 'string' }, 'POST'),
    ],
  },
  linear: {
    url: 'https://api.linear.app',
    auth: 'header',
    keyName: 'Authorization',
    actions: [
      linear(
        'search_issues',
        { term: 'string' },
        'query($term:String!){searchIssues(term:$term,first:25){nodes{id identifier title url}}}',
        true,
      ),
      linear('read_issue', id, 'query($id:String!){issue(id:$id){id title description state{name}}}', true),
      linear(
        'create_issue',
        { input: 'object' },
        'mutation($input:IssueCreateInput!){issueCreate(input:$input){success issue{id url}}}',
        false,
      ),
      linear(
        'update_issue',
        { ...id, input: 'object' },
        'mutation($id:String!,$input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success}}',
        false,
      ),
    ],
  },
};
