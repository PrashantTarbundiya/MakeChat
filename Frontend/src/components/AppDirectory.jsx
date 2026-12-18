import { useEffect, useRef, useState } from 'react';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Search, LoaderCircle, ExternalLink, KeyRound, Plus, X } from 'lucide-react';
import { extensionApi as api } from '../utils/extensions';
import { appLogos } from '../utils/appLogos';

const tokenHints = {
  github: {
    placeholder: 'ghp_... or github_pat_...',
    help: 'Use a personal access token limited to the repositories you need.',
    setup: 'https://github.com/settings/applications/new',
  },
  slack: {
    placeholder: 'xoxp-... or xoxb-...',
    help: 'Paste a Slack User Token (xoxp-) or Bot Token (xoxb-).',
    setup: 'https://api.slack.com/apps',
  },
};

const apps = [
  {
    id: 'gmail',
    name: 'Gmail',
    description: 'Search your inbox, read messages, draft replies and send email.',
  },
  { id: 'github', name: 'GitHub', description: 'Review code, read pull requests and create issues.' },
  { id: 'slack', name: 'Slack', description: 'Search conversations, read channels and post messages.' },
  {
    id: 'drive',
    name: 'Google Drive',
    description: 'Find files and read the text of Google Docs in your Drive.',
  },
  { id: 'calendar', name: 'Google Calendar', description: 'Check your schedule and create calendar events.' },
  { id: 'tasks', name: 'Google Tasks', description: 'Browse task lists, check upcoming work and add tasks.' },
  { id: 'docs', name: 'Google Docs', description: 'Read and summarize a document using its link or ID.' },
  {
    id: 'sheets',
    name: 'Google Sheets',
    description: 'Read a range of cells and compare values in a spreadsheet.',
  },
  { id: 'slides', name: 'Google Slides', description: 'Review presentation text and summarize slides.' },
  { id: 'notion', name: 'Notion', description: 'Search your workspace and update pages and databases.' },
  { id: 'linear', name: 'Linear', description: 'Find issues, review project updates and create tasks.' },
  { id: 'sentry', name: 'Sentry', description: 'Explore organizations and dashboards with read access.' },
  { id: 'google', name: 'Google Workspace', description: 'Connect Gmail, Drive and Calendar together.' },
];

function SignInSetup({ app, data }) {
  if (!data.apps) return <p>This server needs the Apps update.</p>;
  if (!data.vault) return <p>Ask the server administrator to enable encrypted connections.</p>;
  const provider = tokenHints[app.id];
  if (!provider) return <p>Ask the server administrator to configure Google OAuth.</p>;
  const needsHttps = app.id === 'slack' && !data.oauthCallback?.startsWith('https://');
  return (
    <div className="app-setup">
      <p>
        To enable direct sign-in, the server administrator must register a {app.name} app and add its client
        ID and secret to MakeChat.
      </p>
      {needsHttps ? (
        <p>Slack requires an HTTPS callback. Set PUBLIC_API_URL to a secure backend URL.</p>
      ) : (
        data.oauthCallback && (
          <p>
            Callback URL<code>{data.oauthCallback}</code>
          </p>
        )
      )}
      <a href={provider.setup} target="_blank" rel="noopener noreferrer">
        Open {app.name} settings <ExternalLink />
      </a>
    </div>
  );
}

function accountFor(app, sources) {
  const matches = sources.filter((s) => s.app === app.id);
  return matches.find((s) => s.hasSecret) || matches[0];
}

// The popup is isolated from the chat. A private channel also works after a
// provider changes its opener policy or sends the user through another origin.
function authorize(app, source, signal) {
  const popup = window.open('about:blank', '_blank', 'width=600,height=760');
  if (!popup) throw new Error('Allow pop-ups for MakeChat and select Connect again.');
  popup.opener = null;
  popup.document.title = 'Connect ' + app.name;
  popup.document.body.textContent = 'Opening ' + app.name + '…';
  popup.document.body.style.cssText = 'background:#151618;color:white;font:16px system-ui;padding:32px';
  return new Promise((resolve, reject) => {
    let channel;
    const timer = setTimeout(
      () => finish(new Error('Sign-in timed out. Select Connect to try again.')),
      600000,
    );
    const cancel = () => finish(new Error('Sign-in cancelled'));
    function finish(error, receipt) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      channel?.close();
      if (error) {
        try {
          popup.close();
        } catch {
          /* The provider can isolate its window. */
        }
        reject(error);
      } else resolve(receipt);
    }
    signal.addEventListener('abort', cancel, { once: true });
    api('/apps/' + app.id + '/connect', { id: source?._id }, 'POST', signal)
      .then(({ url }) => {
        if (signal.aborted) return;
        const target = new URL(url);
        const state = target.searchParams.get('state');
        if (target.protocol !== 'https:' || !state) throw new Error('Invalid authorization URL');
        channel = new BroadcastChannel('makechat-connect-' + state);
        channel.onmessage = ({ data }) => {
          if (typeof data?.receipt !== 'string') return;
          channel.postMessage('received');
          finish(
            data.receipt ? null : new Error('Sign-in was declined. Your connections are unchanged.'),
            data.receipt,
          );
        };
        popup.location.replace(target.href);
      })
      .catch(() => finish(new Error('Could not open ' + app.name + '. Please try again.')));
  });
}

export function AppDirectory({ data, update, ext, edit, advanced, onBusy }) {
  const [query, setQuery] = useState('');
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [manage, setManage] = useState(null);
  const [tokenForm, setTokenForm] = useState(null);
  const [tokenValue, setTokenValue] = useState('');
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);
  const attempt = useRef(null);
  const reduced = useReducedMotion();
  useEffect(() => () => attempt.current?.abort(), []);
  const connected = apps.filter((app) => accountFor(app, data.sources)?.hasSecret);
  const visible = (connectedOnly ? connected : apps).filter((app) =>
    (app.name + ' ' + app.description).toLowerCase().includes(query.trim().toLowerCase()),
  );
  async function perform(app, task) {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setNotice(null);
    onBusy(true);
    setPending({ app });
    try {
      const text = await task(controller.signal);
      setManage(null);
      await update();
      setNotice({ text });
    } catch (error) {
      if (!controller.signal.aborted) setNotice({ error: true, text: error.message });
    } finally {
      attempt.current = null;
      onBusy(false);
      setPending(null);
    }
  }
  function connect(app, source) {
    setTokenForm(null);
    setTokenValue('');
    perform(app, async (signal) => {
      setPending({ app, waiting: true });
      const receipt = await authorize(app, source, signal);
      if (signal.aborted) return;
      setPending({ app });
      const result = await api('/apps/complete', { receipt });
      if (result.status === 'sync required')
        return app.name + ' signed in. Choose Sync tools to retry discovery.';
      return (
        app.name +
        ' connected. ' +
        (result.enabled
          ? 'Turn on Tools or pin the app in chat.'
          : 'Enable it under Manage to use it with Tools.')
      );
    });
  }
  function connectToken(app, source) {
    const token = tokenValue.trim();
    if (!token) {
      setNotice({ error: true, text: `Enter a valid ${app.name} token.` });
      return;
    }
    perform(app, async () => {
      const result = await api('/apps/' + app.id + '/token', { id: source?._id, token });
      setTokenForm(null);
      setTokenValue('');
      return (
        app.name +
        (result.account ? ` (${result.account})` : '') +
        ' connected. ' +
        (result.enabled
          ? 'Turn on Tools or pin the app in chat.'
          : 'Enable it under Manage to use it with Tools.')
      );
    });
  }
  function disconnect(app, source) {
    if (
      !window.confirm(
        'Disconnect ' + app.name + ' from MakeChat? This removes the saved connection and its tool settings.',
      )
    )
      return;
    perform(app, async () => {
      await api('/sources/' + source._id, null, 'DELETE');
      const key = source.kind === 'remote' ? 'mcp' : 'connectors';
      if (ext.prefs[key].includes(source._id))
        ext.change({ [key]: ext.prefs[key].filter((id) => id !== source._id) });
      return app.name + ' disconnected from MakeChat.';
    });
  }
  if (data.vault === undefined)
    return (
      <div className="app-loading" role="status">
        <LoaderCircle className="app-spinner" size={18} />
        Loading apps…
      </div>
    );
  return (
    <div className="app-directory">
      <div className="app-toolbar">
        <label>
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Search apps"
            aria-label="Search apps"
            value={query}
            onChange={(e) => {
              setManage(null);
              setQuery(e.target.value);
            }}
          />
        </label>
        <div className="app-filter" data-connected={connectedOnly}>
          <button
            aria-pressed={!connectedOnly}
            onClick={() => {
              setManage(null);
              setConnectedOnly(false);
            }}
          >
            All apps
          </button>
          <button
            aria-pressed={connectedOnly}
            onClick={() => {
              setManage(null);
              setConnectedOnly(true);
            }}
          >
            Connected <span>{connected.length}</span>
          </button>
        </div>
      </div>
      {pending && (
        <div className="app-notice" role="status">
          <LoaderCircle className="app-spinner" />
          {pending.waiting
            ? 'Finish signing in to ' + pending.app.name + ' in the new window.'
            : 'Updating ' + pending.app.name + '…'}
          {pending.waiting && <button onClick={() => attempt.current?.abort()}>Cancel</button>}
        </div>
      )}
      {notice && (
        <div className="app-notice" role={notice.error ? 'alert' : 'status'}>
          {notice.text}
          <button aria-label="Dismiss message" onClick={() => setNotice(null)}>
            <X />
          </button>
        </div>
      )}
      <div className="app-grid">
        {visible.map((app) => {
          const source = accountFor(app, data.sources);
          const linked = source?.hasSecret;
          const ready = data.apps?.[app.id] === true;
          const tokenCapable = data.vault === true && Object.hasOwn(tokenHints, app.id);
          const syncing = linked && source.status === 'sync required';
          const expanded = manage === app.id;
          const enteringToken = tokenForm === app.id;
          return (
            <Motion.section
              className="app-tile"
              key={app.id}
              aria-label={app.name}
              layout={reduced ? false : 'position'}
              transition={{ layout: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
              data-expanded={expanded || enteringToken}
            >
              <div className="app-id">
                <img src={appLogos[app.id]} alt="" width="44" height="44" />
                <div>
                  <h3>{app.name}</h3>
                  {linked && (
                    <span className="app-linked">
                      <Check />
                      {syncing ? 'Needs sync' : 'Connected'}
                    </span>
                  )}
                </div>
              </div>
              <p className="app-description">{app.description}</p>
              <div className="app-action">
                {linked ? (
                  <button
                    aria-expanded={expanded}
                    aria-controls={expanded ? 'manage-' + app.id : undefined}
                    onClick={() => {
                      setTokenForm(null);
                      setTokenValue('');
                      setManage(expanded ? null : app.id);
                    }}
                  >
                    Manage <ChevronDown />
                  </button>
                ) : ready ? (
                  <button
                    className="app-connect"
                    aria-label={'Connect ' + app.name}
                    disabled={!!pending}
                    onClick={() => connect(app, source)}
                  >
                    Connect <ExternalLink />
                  </button>
                ) : (
                  <button
                    aria-expanded={expanded}
                    aria-controls={expanded ? 'manage-' + app.id : undefined}
                    disabled={!!pending}
                    onClick={() => {
                      setTokenForm(null);
                      setTokenValue('');
                      setManage(expanded ? null : app.id);
                    }}
                  >
                    Set up sign-in <ChevronDown />
                  </button>
                )}
                {tokenCapable && (!linked || enteringToken) && (
                  <button
                    className="app-use-token"
                    aria-expanded={enteringToken}
                    aria-label={(enteringToken ? 'Cancel token entry for ' : 'Use token for ') + app.name}
                    disabled={!!pending}
                    onClick={() => {
                      setManage(null);
                      setTokenValue('');
                      setTokenForm(enteringToken ? null : app.id);
                    }}
                  >
                    <KeyRound /> {enteringToken ? 'Cancel' : 'Use token'}
                  </button>
                )}
                {syncing && (
                  <button
                    disabled={!!pending}
                    onClick={() =>
                      perform(app, async () => {
                        await api('/sources/' + source._id + '/sync', {});
                        return app.name + ' tools synced.';
                      })
                    }
                  >
                    Sync tools
                  </button>
                )}
              </div>
              {enteringToken && tokenCapable && (
                <form
                  className="app-token-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    connectToken(app, source);
                  }}
                >
                  <p>{tokenHints[app.id].help}</p>
                  <div className="app-token-row">
                    <input
                      type="password"
                      autoComplete="off"
                      aria-label={app.name + ' access token'}
                      placeholder={tokenHints[app.id].placeholder}
                      value={tokenValue}
                      onChange={(e) => setTokenValue(e.target.value)}
                    />
                    <button type="submit" className="app-connect" disabled={!!pending || !tokenValue.trim()}>
                      Save
                    </button>
                  </div>
                </form>
              )}
              {expanded && (
                <div id={'manage-' + app.id} className="app-manage">
                  {linked ? (
                    <>
                      <button disabled={!!pending} onClick={() => edit(source)}>
                        Tool settings ({source.catalog?.tools?.length || 0})
                      </button>
                      {!ready && tokenCapable && <SignInSetup app={app} data={data} />}
                      {ready && (
                        <button disabled={!!pending} onClick={() => connect(app, source)}>
                          Connect with {app.name}
                        </button>
                      )}
                      {tokenCapable && (
                        <button
                          disabled={!!pending}
                          onClick={() => {
                            setManage(null);
                            setTokenValue('');
                            setTokenForm(app.id);
                          }}
                        >
                          Use token
                        </button>
                      )}
                      <button
                        disabled={!!pending}
                        className="app-remove"
                        onClick={() => disconnect(app, source)}
                      >
                        Disconnect
                      </button>
                    </>
                  ) : (
                    <SignInSetup app={app} data={data} />
                  )}
                </div>
              )}
            </Motion.section>
          );
        })}
      </div>
      {!visible.length && (
        <p className="app-empty">
          {query ? 'No matching apps' : 'No apps connected yet'}{' '}
          <button
            onClick={() => {
              setQuery('');
              setConnectedOnly(false);
            }}
          >
            Browse all apps
          </button>
        </p>
      )}
      <div className="app-footer">
        <p>
          New apps ask before running a tool. Use <strong>@</strong> in chat to select an app.
        </p>
        <button onClick={advanced} disabled={!!pending}>
          <Plus /> Custom server
        </button>
      </div>
    </div>
  );
}
