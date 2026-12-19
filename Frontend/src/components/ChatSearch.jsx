import { useLayoutEffect, useRef, useState } from 'react';
import { MessageSquare, Pin, Search, X } from 'lucide-react';
import { useChatHistory } from './useChatHistory';
import './chat-search.css';

export function ChatSearch({ userId, history, projectNames, revision, onSelect, onClose }) {
  const [search, setSearch] = useState('');
  const field = useRef(null);
  const dialog = useRef(null);
  const query = search.trim();
  // Reuse loaded history while the field is empty. Searches have their own
  // request and pagination so the sidebar keeps its scroll position and rows.
  const results = useChatHistory(query ? userId : null, query, revision);
  const { chats, status, more, reload } = query ? results : history;

  useLayoutEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    // Update React in the same event so an immediate Ctrl+K can open a new dialog.
    dialog.current.close();
    onClose();
  }

  function select(id) {
    close();
    onSelect(id);
  }

  function navigate(event) {
    if (event.nativeEvent.isComposing) return;
    const input = field.current;
    if (event.key === 'Enter' && event.target === input && chats.length) {
      event.preventDefault();
      select(chats[0]._id);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const items = [input, ...dialog.current.querySelectorAll('.chat-search-results button')];
    const index = items.indexOf(event.target);
    if (index === -1) return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    items[(index + direction + items.length) % items.length].focus();
  }

  return (
    <dialog className="chat-search" aria-label="Search chats" onKeyDown={navigate}
      ref={dialog}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="chat-search-panel">
        <div className="chat-search-field">
          <Search size={20} aria-hidden="true" />
          <input ref={field} autoFocus type="text" aria-label="Search chat titles"
            placeholder="Search chats" maxLength={256} autoComplete="off" value={search}
            onChange={event => setSearch(event.target.value)} />
          {search && <button onClick={() => { setSearch(''); field.current.focus(); }}>Clear</button>}
          <button aria-label="Close search" onClick={close}><X size={18} /></button>
        </div>
        <div className="chat-search-results" key={query}>
          <h2>{query ? 'Search results' : 'Your chats'}</h2>
          {chats.map(chat => {
            const Icon = chat.pinned ? Pin : MessageSquare;
            return (
              <button key={chat._id} className="chat-search-hit" onClick={() => select(chat._id)}>
                <Icon size={17} aria-label={chat.pinned ? 'Pinned' : undefined} />
                <span>{chat.title}</span>
                {projectNames.has(chat.projectId) && <small>{projectNames.get(chat.projectId)}</small>}
              </button>
            );
          })}
          {status === 'loading' && <p role="status">{query ? 'Searching…' : 'Loading chats…'}</p>}
          {status === 'ready' && !chats.length && <p role="status">{query ? 'No matching chats' : 'No saved chats yet'}</p>}
          {status === 'failed' && <button className="side-link" onClick={reload}>Try again</button>}
          {status === 'ready' && more && <button className="side-link" onClick={more}>Load more chats</button>}
        </div>
      </div>
    </dialog>
  );
}
