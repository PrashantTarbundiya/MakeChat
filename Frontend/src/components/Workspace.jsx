import { lazyFeature } from '../utils/lazyFeature.jsx';
import Markdown from 'react-markdown';
import { Flow, Team, Analytics } from './Workflow';
import {
  Workflow,
  Users,
  ChartColumn,
  LayoutGrid,
  ArrowLeft,
  FolderPlus,
  FileText,
  ChevronDown,
  Paperclip,
  UserRound,
  LockKeyhole,
} from 'lucide-react';
import { Brain, Board } from './Visuals';
import { Box, Network, LayoutDashboard } from 'lucide-react';
import { Suspense, createElement } from 'react';
import { Tasks, Runner } from './Tasks';
import { ListChecks, SquareTerminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Folder, PanelsTopLeft, X, Ghost, Plus, ChevronRight, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { Expand, FocusView, Visual } from './WorkspacePreview';
import { Maximize2, Minimize2, Trash2 } from 'lucide-react';
import { workspace, visualKind } from '../utils/workspace';
import './workspace.css';
const Studio = lazyFeature(() => import('./Studio'), 'the 3D studio');
const tabs = {
  Projects: Folder,
  Artifacts: PanelsTopLeft,
  Tasks: ListChecks,
  Code: SquareTerminal,
  '3D': Box,
  Canvas: LayoutDashboard,
  Brain: Network,
  Flows: Workflow,
  Team: Users,
  Usage: ChartColumn,
};
const groups = [
  ['Library', ['Projects', 'Artifacts', 'Brain']],
  ['Tools', ['Tasks', 'Code', '3D', 'Canvas', 'Flows']],
  ['Manage', ['Team', 'Usage']],
];
const labels = { '3D': '3D studio', Brain: 'Knowledge', Flows: 'Workflows', Code: 'Code runner' };
const blank = { name: '', instructions: '', reference: '' };
export default function Workspace({
  initial,
  projectId,
  messages,
  close,
  navigate,
  onChatDeleted,
  onProjectDeleted,
}) {
  const ref = useRef(null);
  const [showSource, editSource] = useState(false);
  const [expanded, expand] = useState(null);
  const [wide, setWide] = useState(false);
  const [tab, setTab] = useState(initial.tab);
  const [projects, setProjects] = useState([]);
  const [scope, scopeTo] = useState(projectId || '');
  const [project, setProject] = useState(initial.create ? blank : null);
  const [assets, setAssets] = useState([]);
  const [asset, setAsset] = useState(initial.asset);
  const [refresh, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const query = scope ? '?projectId=' + scope : '';
  const [loaded, setLoaded] = useState(false);
  const ready = !scope || project?._id === scope;
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const get = (path) => workspace(path, undefined, 'GET', controller.signal);
    setError('');
    Promise.all([get('/projects'), get('/assets' + query), scope ? get('/projects/' + scope) : null])
      .then(([list, rows, detail]) => {
        if (!controller.signal.aborted) {
          setLoaded(true);
          setProjects(list);
          setAssets(rows);
          setProject((old) => (!scope && old && !old._id ? old : detail));
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [query, scope, refresh]);
  async function act(fn) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await fn();
    } catch (e) {
      toast.error(e.message);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function switchProject(id) {
    scopeTo(id);
    setNotice('');
    setProject(null);
    setLoaded(false);
    setAssets([]);
    setAsset(null);
    reload((n) => n + 1);
  }
  function saveProject() {
    act(async () => {
      const row = await workspace('/projects' + (scope ? '/' + scope : ''), project, scope ? 'PUT' : 'POST');
      switchProject(row._id);
      toast.success('Project saved');
    });
  }
  function save(item = asset) {
    return act(async () => {
      if (item.content.length > 400000)
        throw new Error(
          'This item exceeds the 400,000 character limit. Remove a card or shorten its content.',
        );
      const saved = await workspace(
        '/assets' + (item._id ? '/' + item._id : ''),
        { ...item, projectId: scope || null },
        item._id ? 'PUT' : 'POST',
      );
      setAsset((old) =>
        old && old !== item && old._id === item._id
          ? { ...old, _id: saved._id, version: saved.version }
          : saved,
      );
      reload((n) => n + 1);
      setNotice('Saved ' + saved.name);
    });
  }
  function open(id) {
    act(async () => setAsset(await workspace('/assets/' + id + query)));
  }
  const canRemove = (row) => !scope || project?.isOwner || row?.mine;
  function removeAsset(item) {
    if (
      !item?._id ||
      !window.confirm(
        'Delete “' + item.name + '”' + (scope ? ' for all project members' : '') + '? This cannot be undone.',
      )
    )
      return;
    act(async () => {
      await workspace('/assets/' + item._id + query, { version: item.version }, 'DELETE');
      setAssets((old) => old.filter((a) => a._id !== item._id));
      setAsset((old) => (old?._id === item._id ? null : old));
      setNotice('Deleted ' + item.name);
      reload((n) => n + 1);
    });
  }
  function removeProject() {
    if (
      !window.confirm(
        'Delete “' +
          project.name +
          '” and its instructions? Sharing will end. Chats and files will move to each owner’s personal library.',
      )
    )
      return;
    act(async () => {
      await workspace('/projects/' + scope, { version: project.version }, 'DELETE');
      setProjects((old) => old.filter((row) => row._id !== scope));
      switchProject('');
      setNotice('Project deleted. Files and chats are now personal.');
      onProjectDeleted?.(scope);
    });
  }
  function removeChat(chat) {
    if (!window.confirm('Delete chat “' + chat.title + '” and its messages? This cannot be undone.')) return;
    act(async () => {
      const response = await fetch(import.meta.env.VITE_API_URL + '/api/chat/' + chat._id, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
      });
      if (!response.ok) throw Error('Chat deletion failed. Try again.');
      onChatDeleted?.(chat._id);
      setProject((old) => (old ? { ...old, chats: old.chats.filter((row) => row._id !== chat._id) } : old));
      setNotice('Chat deleted');
      reload((n) => n + 1);
    });
  }
  const common = {
    loaded,
    showSource,
    removeAsset,
    canRemove,
    expand,
    removeChat,
    asset,
    setAsset,
    save,
    assets,
    open,
    scope,
    project,
    act,
    busy,
    messages,
    refresh: () => reload((n) => n + 1),
    setTab: (key) => {
      editSource(tab === '3D' && key === 'Artifacts');
      setTab(key);
    },
  };
  function changeTab(key) {
    if (tab === key || busy) return;
    setNotice('');
    setAsset(null);
    editSource(false);
    setTab(key);
  }
  return (
    <dialog
      ref={ref}
      className="mc-ws"
      data-wide={wide}
      onCancel={(e) => {
        e.preventDefault();
        if (wide) setWide(false);
        else close();
      }}
      aria-label="Workspace"
      onClick={(e) => {
        if (e.target === ref.current) {
          const b = ref.current.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
        }
      }}
    >
      <header>
        <LayoutGrid size={20} aria-hidden="true" />
        <strong>Workspace</strong>
        <label className="ws-picker">
          {scope ? <Folder size={15} /> : <UserRound size={15} />}
          <select
            disabled={busy}
            aria-label="Project"
            value={scope}
            onChange={(e) => switchProject(e.target.value)}
          >
            <option value="">Personal</option>
            {projects.map((row) => (
              <option key={row._id} value={row._id}>
                {row.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <button
          className="ws-close"
          aria-label={wide ? 'Restore workspace' : 'Full screen workspace'}
          aria-pressed={wide}
          onClick={() => setWide(!wide)}
        >
          {wide ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        <button className="ws-close" onClick={close} aria-label="Close workspace">
          <X size={18} />
        </button>
      </header>
      <nav aria-label="Workspace sections">
        {groups.map(([label, keys]) => (
          <div key={label}>
            <h3>{label}</h3>
            {keys.map((key) => (
              <button key={key} disabled={busy} aria-pressed={key === tab} onClick={() => changeTab(key)}>
                {createElement(tabs[key], { size: 17 })}
                {labels[key] || key}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <label className="ws-mobile-nav">
        {createElement(tabs[tab], { size: 17 })}
        <select
          aria-label="Workspace section"
          value={tab}
          disabled={busy}
          onChange={(e) => changeTab(e.target.value)}
        >
          {groups.map(([label, keys]) => (
            <optgroup key={label} label={label}>
              {keys.map((key) => (
                <option key={key} value={key}>
                  {labels[key] || key}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown size={16} />
      </label>
      <main key={tab} aria-label={labels[tab] || tab}>
        {scope && !['Code', 'Tasks', 'Usage'].includes(tab) && (
          <div className="ws-scope">
            <LockKeyhole size={13} /> Project members share files. Your chats stay private.
          </div>
        )}
        {notice && (
          <p role="status" style={{ color: '#7be1bc' }}>
            {notice}
          </p>
        )}
        {error && (
          <div role="alert">
            {error} <button onClick={() => reload((n) => n + 1)}>Refresh</button>
          </div>
        )}
        {!ready ? (
          <p>Opening project…</p>
        ) : (
          <>
            {tab === 'Projects' && (
              <>
                {!project && (
                  <>
                    <div className="ws-row ws-title">
                      <h2>Projects</h2>
                      <button onClick={() => navigate('/chat?temporary=1')}>
                        <Ghost size={16} />
                        Temporary chat
                      </button>
                      <button
                        className="primary"
                        onClick={() => {
                          switchProject('');
                          setProject(blank);
                        }}
                      >
                        <Plus size={16} /> New project
                      </button>
                    </div>
                    {loaded && projects.length > 0 && (
                      <p>Choose a project to open its chats, instructions and files.</p>
                    )}
                    {!loaded && !error && <p role="status">Loading projects…</p>}
                    {loaded && !projects.length && (
                      <div className="ws-empty">
                        <div className="ws-empty-icon">
                          <FolderPlus size={28} />
                        </div>
                        <h3>Keep related chats together</h3>
                        <p>Create a project to give your chats shared instructions, notes and files.</p>
                      </div>
                    )}
                    <div className="ws-library">
                      {projects.map((c) => (
                        <button className="ws-list" key={c._id} onClick={() => switchProject(c._id)}>
                          <Folder size={18} />
                          <b>{c.name}</b>
                          {c.updatedAt && (
                            <time dateTime={c.updatedAt}>
                              {new Date(c.updatedAt).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </time>
                          )}
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {project && (
                  <section>
                    <button className="ws-back" onClick={() => switchProject('')}>
                      <ArrowLeft size={15} />
                      All projects
                    </button>
                    <div className="ws-row">
                      <h2>{scope ? project.name : 'Create project'}</h2>
                      {scope && project.isOwner && (
                        <button className="ws-delete" disabled={busy} onClick={removeProject}>
                          <Trash2 size={15} />
                          Delete project
                        </button>
                      )}
                      {scope && (
                        <button className="primary" onClick={() => navigate('/chat?project=' + scope)}>
                          Start chat
                        </button>
                      )}
                    </div>
                    <label>
                      Name
                      <input
                        readOnly={!!scope && !project.isOwner}
                        maxLength={100}
                        value={project.name}
                        placeholder="Project name"
                        onChange={(e) => setProject({ ...project, name: e.target.value })}
                      />
                    </label>
                    <label>
                      Instructions
                      <textarea
                        readOnly={!!scope && !project.isOwner}
                        maxLength={4000}
                        value={project.instructions}
                        placeholder="How should MakeChat help in this project?"
                        onChange={(e) => setProject({ ...project, instructions: e.target.value })}
                      />
                    </label>
                    <label>
                      Shared reference notes
                      <textarea
                        readOnly={!!scope && !project.isOwner}
                        maxLength={60000}
                        value={project.reference}
                        onChange={(e) => setProject({ ...project, reference: e.target.value })}
                      />
                    </label>
                    {(!scope || project.isOwner) && (
                      <div className="ws-row">
                        <button
                          className="primary"
                          disabled={busy || !project.name.trim()}
                          onClick={saveProject}
                        >
                          <Save size={16} />
                          Save project
                        </button>
                        <label className="ws-upload">
                          <Paperclip size={15} /> Add text file
                          <input
                            type="file"
                            accept=".txt,.md,.csv,.json"
                            onChange={(e) => {
                              const f = e.target.files[0];
                              if (f)
                                act(async () => {
                                  if (f.size > 60000) throw Error('Choose a file under 60 KB.');
                                  const reference =
                                    project.reference + '\n' + f.name + '\n' + (await f.text());
                                  if (reference.length > 60000) throw Error('Project notes are full.');
                                  setProject({ ...project, reference });
                                });
                            }}
                          />
                        </label>
                      </div>
                    )}
                    {scope && (
                      <>
                        <h3>My chats</h3>
                        {!project.chats?.length && <p>Start a chat to use these instructions and notes.</p>}
                        {project.chats?.map((c) => (
                          <div className="ws-entry" key={c._id}>
                            <button className="ws-list" onClick={() => navigate('/chat/' + c._id)}>
                              {c.title}
                              <ChevronRight size={15} />
                            </button>
                            <button
                              className="ws-delete"
                              aria-label={'Delete chat ' + c.title}
                              disabled={busy}
                              onClick={() => removeChat(c)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </>
                    )}
                  </section>
                )}
              </>
            )}
            <Suspense fallback={<p>Opening scene…</p>}>
              {tab === '3D' && <Studio key={scope} {...common} />}
              {tab === 'Canvas' && <Board key={scope} {...common} />}
              {tab === 'Brain' && <Brain key={scope + refresh} {...common} navigate={navigate} />}
            </Suspense>
            {tab === 'Flows' && <Flow key={scope} {...common} />}
            {tab === 'Team' && <Team key={scope} {...common} switchProject={switchProject} />}
            {tab === 'Usage' && <Analytics />}
            {tab === 'Tasks' && <Tasks {...common} />}
            {tab === 'Code' && <Runner initial={asset} />}
            {tab === 'Artifacts' && <Artifacts {...common} />}
          </>
        )}
      </main>
      {expanded && <FocusView item={expanded} close={() => expand(null)} />}
    </dialog>
  );
}

function Artifacts({
  asset,
  setAsset,
  assets,
  open,
  save,
  busy,
  setTab,
  canRemove,
  removeAsset,
  expand,
  showSource,
}) {
  const [preview, setPreview] = useState(showSource ? false : null);
  const visual = asset && visualKind(asset.language, asset.content);
  const showing = preview ?? Boolean(visual && asset?._id);
  if (!asset)
    return (
      <>
        <div className="ws-row">
          <h2>Artifacts</h2>
          <button
            className="primary"
            onClick={() =>
              setAsset({ kind: 'artifact', name: 'Untitled', language: 'markdown', content: '' })
            }
          >
            <Plus size={16} />
            New artifact
          </button>
        </div>
        {assets.some((a) => a.kind === 'artifact') ? (
          <p>Open a saved draft to edit or preview it.</p>
        ) : (
          <div className="ws-empty">
            <div className="ws-empty-icon">
              <FileText size={28} />
            </div>
            <h3>Your drafts will appear here</h3>
            <p>Start a new artifact or choose Open as artifact on a chat reply.</p>
          </div>
        )}
        {assets
          .filter((a) => a.kind === 'artifact')
          .map((a) => (
            <div className="ws-entry" key={a._id}>
              <button
                className="ws-list"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  open(a._id);
                }}
              >
                <FileText size={17} />
                <b>{a.name}</b>
                <span>{a.language}</span>
                <ChevronRight size={16} />
              </button>
              {canRemove(a) && (
                <button
                  className="ws-delete"
                  disabled={busy}
                  aria-label={'Delete ' + a.name}
                  onClick={() => removeAsset(a)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
      </>
    );
  return (
    <>
      <div className="ws-row">
        <button
          onClick={() => {
            setAsset(null);
            setPreview(false);
          }}
        >
          All artifacts
        </button>
        {visual && <Expand item={asset} onOpen={expand} />}
        {visual === '3d' && <button onClick={() => setTab('3D')}>Open in studio</button>}
        {['javascript', 'js', 'py', 'python'].includes(asset.language) && (
          <button onClick={() => setTab('Code')}>Open in runner</button>
        )}
        <button onClick={() => setPreview(!showing)}>{showing ? 'Edit' : 'Preview'}</button>
        <button className="primary" disabled={busy || !asset.name.trim()} onClick={() => save()}>
          <Save size={15} />
          Save
        </button>
      </div>
      <div className="ws-row">
        <input
          aria-label="Artifact name"
          value={asset.name}
          onChange={(e) => setAsset({ ...asset, name: e.target.value })}
        />
        <input
          aria-label="Language"
          style={{ maxWidth: 105 }}
          value={asset.language}
          onChange={(e) => setAsset({ ...asset, language: e.target.value })}
        />
      </div>
      {!showing ? (
        <textarea
          className="ws-code"
          spellCheck={false}
          aria-label="Artifact content"
          value={asset.content}
          onChange={(e) => setAsset({ ...asset, content: e.target.value })}
        />
      ) : visual ? (
        <div className="ws-stage ws-visual">
          <Visual item={asset} />
        </div>
      ) : asset.language === 'html' ? (
        <iframe
          sandbox=""
          title="Static preview"
          srcDoc={
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';img-src data:">' +
            asset.content
          }
        />
      ) : ['md', 'markdown'].includes(asset.language) ? (
        <div className="ws-markdown">
          <Markdown
            skipHtml
            components={{
              img: ({ alt }) => <span>{alt}</span>,
              a: ({ href, children }) => (
                <a href={href} rel="noreferrer" target="_blank">
                  {children}
                </a>
              ),
            }}
          >
            {asset.content}
          </Markdown>
        </div>
      ) : (
        <pre>{asset.content}</pre>
      )}
    </>
  );
}
