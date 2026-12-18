import { useEffect, useId, useRef, useState } from 'react';
import { Brain, ChevronDown, Globe, ArrowDown } from 'lucide-react';
import './thinking.css';

function Duration({ startedAt }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <span className="mc-thought-time" aria-hidden="true">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}

// Model notes are text, never executable Markdown widgets or a second answer.
function Notes({ content, live }) {
  const region = useRef(null);
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    const el = region.current;
    if (live && follow) el.scrollTop = el.scrollHeight;
  }, [live, content, follow]);
  const scroll = () => {
    const el = region.current;
    setFollow(el.scrollHeight - el.clientHeight - el.scrollTop < 25);
  };
  return (
    <div className="mc-note-body">
      <div
        ref={region}
        className="mc-notes"
        tabIndex={0}
        aria-label="Thinking notes"
        role="region"
        onScroll={scroll}
      >
        {content
          .trim()
          .split(/\n\s*\n/)
          .map((p, i) => (
            <p key={i}>
              {p
                .replace(/^#{1,6}\s+/, '')
                .split(/(\*\*[^*\n]+\*\*)/g)
                .map((part, j) => (j % 2 ? <strong key={j}>{part.slice(2, -2)}</strong> : part))}
            </p>
          ))}
      </div>
      {live && !follow && (
        <button type="button" className="mc-latest" onClick={() => setFollow(true)}>
          <ArrowDown size={13} /> Latest
        </button>
      )}
    </div>
  );
}

export function ThinkingView({
  content = '',
  isLoading = false,
  startedAt,
  duration,
  stage,
  stopped = false,
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(isLoading);
  const hasNotes = Boolean(content.trim());
  const open = hasNotes && expanded;
  const search = isLoading && stage === 'searching' && !hasNotes;
  const Icon = search ? Globe : Brain;
  const seconds = Math.max(1, Math.round((duration || 0) / 1000));
  let label = duration
    ? 'Thought for ' + (duration < 1000 ? 'less than a second' : seconds + 's')
    : 'Thinking notes';
  if (stopped) label = 'Thinking stopped';
  if (isLoading) label = search ? 'Searching the web' : 'Deep thinking';
  if (!isLoading && !hasNotes) return null;
  return (
    <section className="mc-thought" data-live={isLoading} data-generation={isLoading ? 'think' : undefined}>
      <button
        type="button"
        disabled={!hasNotes}
        className="mc-thought-toggle"
        aria-expanded={open}
        aria-controls={hasNotes ? id : undefined}
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="mc-thought-mark" aria-hidden="true">
          <Icon size={17} strokeWidth={1.7} />
        </span>
        <span role={isLoading ? 'status' : undefined}>{label}</span>
        {isLoading && startedAt && <Duration startedAt={startedAt} />}
        {hasNotes && <ChevronDown className="mc-thought-chevron" size={15} aria-hidden="true" />}
      </button>
      {hasNotes && (
        <div id={id} className="mc-thought-panel" hidden={!open}>
          {open && <Notes content={content} live={isLoading} />}
        </div>
      )}
    </section>
  );
}
