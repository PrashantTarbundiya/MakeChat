import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, Ellipsis, Folder, FolderInput, LayoutGrid, MessageSquare,
  Pencil, Pin, PinOff, Plus, Search, Settings2, Share2, Shapes, SquarePen, Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { connection, fetchWithRetry } from '../utils/apiFetch';
import { expireSession } from '../utils/session';
import { groupChats } from '../utils/sidebar';
import { workspace } from '../utils/workspace';
import { ModelsModal } from './ModelsModal';
import { ChatSearch } from './ChatSearch';
import { SidebarResize } from './SidebarResize';
import { useChatHistory } from './useChatHistory';
import './sidebar.css';

async function updateChat(id, action, body) {
  const token = localStorage.getItem('token');
  const response = await fetchWithRetry(`${import.meta.env.VITE_API_URL}/api/chat/${id}${action}`, {
    method: body ? 'PUT' : 'DELETE',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) expireSession(token);
  if (!response.ok) throw new Error(response.status === 404 ? 'Chat or project unavailable' : 'Could not update chat');
  if (body) return response.json();
}

function ChatDialog({ action, projects, onClose, onSubmit, busy, error }) {
  const { kind, chat } = action;
  const [value, setValue] = useState(kind === 'Move' ? chat.projectId || '' : chat.title);
  const deleting = kind === 'Delete';
  return (
    <dialog className="sidebar-dialog" aria-labelledby="action-title"
      ref={node => { if (node && !node.open) node.showModal(); }}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={event => { event.preventDefault(); onSubmit(value.trim()); }}>
        <h2 id="action-title">{kind} chat{deleting ? '?' : ''}</h2>
        {deleting ? <p>“{chat.title}” will be permanently deleted.</p>
          : kind === 'Rename' ? <input aria-label="Chat title" autoFocus required maxLength={256}
            value={value} onChange={event => setValue(event.target.value)} />
          : <>
            <label>Project
              <select autoFocus value={value} onChange={event => setValue(event.target.value)}>
                <option value="">No project</option>
                {projects.map(project => <option key={project._id} value={project._id}>{project.name}</option>)}
              </select>
            </label>
            <p>The chat stays private. Future replies use the selected project’s instructions.</p>
          </>}
        {error && <div role="alert" className="mt-3 text-rose-300">{error}</div>}
        <div className="dialog-actions">
          <button type="button" autoFocus={deleting} disabled={busy} onClick={onClose}>Cancel</button>
          <button className={deleting ? 'danger' : 'confirm'} disabled={busy ||
            (kind === 'Rename' && !value.trim()) || (kind === 'Move' && value === (chat.projectId || ''))}>
            {busy ? 'Working…' : kind}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function Sidebar({
  user, onNewChat, onDeleted, onSelectChat, currentChatId, backgroundGenerations, refreshTrigger,
  isOpen, setIsOpen, onOpenSettings, onExtensions, projectId, projectRevision,
  onStart, onProject, onMove, onShare,
}) {
  const [modelsOpen, setModelsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [projects, setProjects] = useState([]);
  const [projectError, setProjectError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [menuChat, setMenuChat] = useState(null);
  const [action, setAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const menu = useRef(null);
  const signedIn = !!user?.id && user.id !== 'guest';
  const history = useChatHistory(user?.id, '', refreshTrigger);
  const { chats, change, status, reload, more } = history;
  const groups = useMemo(() => groupChats(chats), [chats]);
  const names = useMemo(() => new Map(projects.map(p => [p._id, p.name])), [projects]);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    const { signal } = controller;
    connection.wait(signal).then(() => workspace('/projects', undefined, 'GET', signal))
      .then(rows => {
        if (signal.aborted) return;
        if (!Array.isArray(rows)) throw new Error();
        setProjects(rows);
        setProjectError(false);
      })
      .catch(() => { if (!signal.aborted) setProjectError(true); });
    return () => controller.abort();
  }, [signedIn, user?.id, projectRevision, retry]);

  function dismissDrawer() {
    if (!matchMedia('(min-width: 1024px)').matches) setIsOpen(false);
  }

  useEffect(() => {
    if (!signedIn || modelsOpen || action) return;
    function shortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || event.altKey || event.shiftKey) return;
      if (event.defaultPrevented || document.querySelector('dialog[open], [role="dialog"]')) return;
      event.preventDefault();
      if (!matchMedia('(min-width: 1024px)').matches) setIsOpen(false);
      setSearchOpen(true);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [signedIn, modelsOpen, action, setIsOpen]);

  function openMenu(event, chat) {
    const panel = menu.current;
    if (panel.matches(':popover-open') && menuChat?._id === chat._id) {
      panel.hidePopover();
      return;
    }
    setMenuChat(chat);
    const rect = event.currentTarget.getBoundingClientRect();
    panel.style.left = Math.max(8, rect.right - 200) + 'px';
    panel.style.top = Math.max(8, rect.bottom + 232 < window.innerHeight ? rect.bottom + 4 : rect.top - 224) + 'px';
    panel.showPopover();
    panel.querySelector('button')?.focus();
  }

  async function commit(kind, chat, value) {
    if (busy) return;
    setBusy(true);
    setDialogError('');
    try {
      if (kind === 'Delete') {
        await updateChat(chat._id, '');
        change(rows => rows.filter(row => row._id !== chat._id));
        onDeleted(chat._id);
      } else if (kind === 'Rename') {
        await updateChat(chat._id, '/rename', { title: value });
        change(rows => rows.map(row => row._id === chat._id ? { ...row, title: value } : row));
      } else {
        const patch = kind === 'Move' ? { projectId: value || null } : { pinned: !chat.pinned };
        const saved = await updateChat(chat._id, '/organization', patch);
        if (kind === 'Move') onMove(chat._id, saved.projectId);
        // Rebuild the cursor when a row crosses the pinned / recent boundary.
        if (kind === 'Pin') reload();
        else change(rows => rows.map(row => row._id === chat._id ? { ...row, ...saved } : row));
        toast.success(kind === 'Move' ? 'Chat moved' : saved.pinned ? 'Chat pinned' : 'Chat unpinned');
      }
      setAction(null);
    } catch (error) {
      if (kind === 'Pin') toast.error(error.message || 'Could not update chat');
      else setDialogError(error.message || 'Could not update chat');
    } finally {
      setBusy(false);
    }
  }

  function choose(kind) {
    menu.current.hidePopover();
    if (kind === 'Share') onShare(menuChat._id);
    else if (kind === 'Pin') commit(kind, menuChat);
    else { setDialogError(''); setAction({ kind, chat: menuChat }); }
  }

  return (
    <>
      <button className="side-backdrop fixed inset-0 bg-black/60 z-30 lg:hidden" aria-label="Close sidebar"
        inert={!isOpen} onClick={() => setIsOpen(false)} />
      <aside id="chat-sidebar" aria-label="Chat history" inert={!isOpen}
        onKeyDown={e => {
          if (e.key !== 'Escape' || menu.current.matches(':popover-open')) return;
          setIsOpen(false);
        }}>
        <div className="side-tools">
          <button className="side-row side-new" onClick={() => { dismissDrawer(); onNewChat(); }}><SquarePen />New chat</button>
          <button className="side-row" onClick={() => { dismissDrawer(); setModelsOpen(true); }}><Shapes />Models</button>
          {onExtensions && <button className="side-row" onClick={() => { dismissDrawer(); onExtensions(); }}><LayoutGrid />Apps</button>}
          {signedIn && <button className="side-row" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k"
            onClick={() => { dismissDrawer(); setSearchOpen(true); }}>
            <Search />Search chats
            <kbd aria-hidden="true" className="ml-auto hidden text-xs font-sans text-zinc-400 lg:inline">
              {/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}
            </kbd>
          </button>}
        </div>

        <div className="side-scroll" onScroll={() => menu.current?.hidePopover?.()}>
          {signedIn && <section aria-label="Projects">
            <div className="side-heading">
              {projects.length ? (
                <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  Projects <ChevronDown className={expanded ? '' : '-rotate-90'} />
                </button>
              ) : <h2>Projects</h2>}
              <button className="side-icon" aria-label="New project" title="New project"
                onClick={() => { dismissDrawer(); onProject('', true); }}><Plus /></button>
            </div>
            {(expanded || !projects.length) && <>
              {projects.slice(0, showAll ? projects.length : 4).map(project =>
                <div className="side-row" key={project._id} data-current={projectId === project._id}>
                  <button className="side-target" title={project.name}
                    onClick={() => { dismissDrawer(); onProject(project._id); }}>
                    <Folder /><span>{project.name}</span>
                  </button>
                  <button className="side-icon" aria-label={`New chat in ${project.name}`} title="New chat in project"
                    onClick={() => { dismissDrawer(); onStart('/chat?project=' + project._id); }}><SquarePen /></button>
                </div>)}
              {projects.length > 4 && <button className="side-link" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${projects.length} projects`}
              </button>}
              {projectError && <button className="side-link" onClick={() => setRetry(n => n + 1)}>Retry loading projects</button>}
            </>}
          </section>}

          {groups.map(([label, rows]) => (
            <section key={label} aria-label={label}>
              <h2 className="side-heading">{label}</h2>
              {rows.map(chat => {
                const current = currentChatId === chat._id;
                const project = names.get(chat.projectId);
                const Icon = chat.pinned ? Pin : chat.projectId ? Folder : MessageSquare;
                return (
                  <div key={chat._id} className="side-row" data-current={current}>
                    <button className="side-target" aria-current={current ? 'page' : undefined}
                      title={project ? `${project} / ${chat.title}` : chat.title}
                      onClick={() => { dismissDrawer(); if (!current) onSelectChat(chat._id); }}>
                      <Icon /><span>{chat.title}</span>
                      {backgroundGenerations?.has(chat._id) && !current && <i aria-label="Generating" />}
                    </button>
                    <button className="side-icon side-more" aria-label={`Options for ${chat.title}`}
                      disabled={busy} onClick={event => openMenu(event, chat)}><Ellipsis /></button>
                  </div>
                );
              })}
            </section>
          ))}
          {status === 'loading' && <p className="side-note" role="status">Loading chats…</p>}
          {status === 'ready' && !chats.length && <p className="side-note">No saved chats yet</p>}
          {status === 'failed' && <button className="side-link" onClick={reload}>Retry loading chats</button>}
          {status === 'ready' && more && <button className="side-link" onClick={more}>Load more chats</button>}
        </div>

        <footer>
          {signedIn ? <button className="side-account" onClick={() => { dismissDrawer(); onOpenSettings(); }}>
            {user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : <b>{user.name?.[0]?.toUpperCase() || 'U'}</b>}
            <span>{user.name || 'User'}</span><Settings2 />
          </button> : <div className="side-shortcuts"><a className="side-row" href="/login">Log in</a><a className="side-row" href="/signup">Sign up</a></div>}
        </footer>
        <SidebarResize />
        <div className="side-menu" popover="auto" ref={menu} role="group" aria-label="Chat options">
          <button onClick={() => choose('Pin')}>{menuChat?.pinned ? <PinOff /> : <Pin />}{menuChat?.pinned ? 'Unpin chat' : 'Pin chat'}</button>
          <button onClick={() => choose('Move')}><FolderInput />Move to project</button>
          <button onClick={() => choose('Rename')}><Pencil />Rename</button>
          <button onClick={() => choose('Share')}><Share2 />Share</button>
          <button className="side-danger" onClick={() => choose('Delete')}><Trash2 />Delete</button>
        </div>
      </aside>
      {searchOpen && signedIn && <ChatSearch
        userId={user.id} history={history} projectNames={names} revision={refreshTrigger}
        onClose={() => setSearchOpen(false)}
        onSelect={id => { if (id !== currentChatId) onSelectChat(id); }}
      />}
      {action && <ChatDialog error={dialogError} action={action} projects={projects} onClose={() => setAction(null)}
        busy={busy} onSubmit={value => commit(action.kind, action.chat, value)} />}
      <ModelsModal isOpen={modelsOpen} onClose={() => setModelsOpen(false)} onSelectModel={onSelectChat} />
    </>
  );
}
