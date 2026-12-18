import { useEffect, useState } from 'react';
import { Check, Clock3, Wrench } from 'lucide-react';

function Approval({ call, onDecide }) {
  const [expired, setExpired] = useState(() => Date.parse(call.expiresAt) <= Date.now());
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(call.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [call.expiresAt]);
  return (
    <div className="ext-approval mt-3 space-y-3">
      <p>{call.isWrite ? 'This action may change external data.' : 'This action reads external data.'}</p>
      <pre className="max-h-48 whitespace-pre-wrap break-all overflow-auto rounded-lg bg-black/50 p-3 text-xs">
        {call.args}
      </pre>
      {expired ? (
        <p>Approval expired. Send a new request to continue.</p>
      ) : (
        <div className="flex gap-2 flex-wrap">
          {['approve', 'deny', 'always'].map((key, i) => (
            <button
              key={key}
              disabled={!onDecide}
              onClick={() => onDecide(call.approvalId, key)}
              className="px-3 py-2 rounded-lg disabled:opacity-50"
            >
              {['Approve once', 'Deny', 'Always allow in this chat'][i]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ToolExecutionView({ calls, onDecide }) {
  if (!calls?.length) return null;
  return (
    <div aria-live="polite" className="my-2 grid gap-2 text-sm text-zinc-200">
      {calls.map((call, index) => {
        const Icon = call.status === 'pending' ? Clock3 : call.status === 'success' ? Check : Wrench;
        return (
          <div key={call.approvalId || index} className="rounded-xl border border-white/10 bg-[#13161a] p-4">
            <div className="flex items-center gap-2">
              <Icon className="h-4 w-4 text-emerald-400" />
              <span className="font-medium break-all">
                {call.source} · {call.toolName}
              </span>
              <span className="ml-auto text-xs text-zinc-400">{call.status}</span>
            </div>
            {call.status === 'pending' && <Approval call={call} onDecide={onDecide} />}
          </div>
        );
      })}
    </div>
  );
}
