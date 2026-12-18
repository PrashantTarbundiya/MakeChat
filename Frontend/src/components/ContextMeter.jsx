import { useSyncExternalStore } from 'react';
import { Gauge } from 'lucide-react';
const idle = () => () => {};
export function ContextMeter({ run, messages, options, change, privateMode }) {
  const current = useSyncExternalStore(run?.subscribe || idle, () => run?.getSnapshot()?.usage);
  const usage = current || messages.at(-1)?.usage;
  const percent = usage?.limit ? Math.min(100, Math.round((usage.used * 100) / usage.limit)) : null;
  return (
    <details
      className="group text-sm text-zinc-300"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false;
          e.currentTarget.querySelector('summary').focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary
        className="flex items-center gap-1.5 p-2 cursor-pointer group-open:text-emerald-300 group-open:bg-emerald-400/10 hover:bg-white/10 rounded-lg transition-colors"
        aria-label="Context and routing"
        title="Context and routing"
      >
        <Gauge size={17} />
        {percent != null && <span className="tabular-nums text-xs">{percent}%</span>}
      </summary>
      <div className="absolute right-3 top-12 w-72 rounded-2xl border border-white/10 bg-[#151617] p-4 space-y-3 shadow-xl">
        <strong className="text-white">Model context</strong>
        {usage ? (
          <>
            <progress className="block accent-emerald-400 w-full" value={usage.used} max={usage.limit} />
            <p className="text-xs leading-relaxed">
              About {usage.used.toLocaleString()} of {usage.limit.toLocaleString()} input tokens on{' '}
              {usage.model}.{' '}
              {usage.window && <span className="block">Model window {usage.window.toLocaleString()} tokens</span>}
              {usage.reply && <span className="block">Reply up to {usage.reply.toLocaleString()} tokens</span>}
              {usage.summarized ? 'Older messages condensed. ' : ''}
              {usage.recalled > 0 && String(usage.recalled) + ' memories used.'}
            </p>
          </>
        ) : (
          <p className="text-xs">The estimate appears when a reply starts.</p>
        )}
        {(privateMode ? ['fallback'] : ['recall', 'fallback']).map((k) => (
          <label className="flex items-start gap-2 text-xs leading-5 cursor-pointer" key={k}>
            <input
              className="accent-emerald-400 mt-1"
              type="checkbox"
              checked={options[k]}
              onChange={(e) => change({ ...options, [k]: e.target.checked })}
            />
            {k === 'recall'
              ? 'Recall related personal chats outside projects'
              : 'Allow a backup text model on OpenRouter before a reply starts. Ultra connector tasks stay on Ultra.'}
          </label>
        ))}
      </div>
    </details>
  );
}
