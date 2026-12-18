import { useState } from 'react';
import { exportReply, saveBlob } from '../utils/replyFiles.js';
import { Download, LoaderCircle, RefreshCw, Pencil, Copy, Check, GitBranch, PanelsTopLeft } from 'lucide-react';

function DownloadAnswer({ content }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download(format) {
    if (!format || busy) return;
    setBusy(true);
    setError('');
    try {
      saveBlob(await exportReply(content, format), 'MakeChat.' + format);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <label className="relative rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white focus-within:ring-1" title="Download answer">
        {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
        <select aria-label="Download answer" className="absolute inset-0 w-full opacity-0 cursor-pointer" value=""
          disabled={busy} onChange={event => download(event.target.value)}>
          <option value="" disabled>Download answer</option>
          <option value="docx">Word (.docx)</option>
          <option value="pdf">PDF</option>
          <option value="md">Markdown</option>
          <option value="txt">Plain text</option>
        </select>
      </label>
      {error && <span className="self-center text-xs text-red-300" role="alert">{error}</span>}
    </>
  );
}

export const MessageActions = ({
  content,
  retryConnector,
  role, 
  isLast, 
  isLoading, 
  onRegenerate, onBranch, onArtifact,
  onEdit, 
  onCopy, 
  isCopied,
  versions,
  currentVersion,
  onVersionChange
}) => {
  if (role === 'user') {
    return (
      <div className="flex justify-end mt-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        <button
          onClick={onEdit}
          className="flex items-center gap-1 px-2 sm:px-3 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs sm:text-sm"
        >
          <Pencil className="w-3 sm:w-4 h-3 sm:h-4" />
          Edit
        </button>
      </div>
    );
  }

  if (role === 'assistant' && !isLoading) {
    return (
      <div className={`flex flex-wrap gap-1 mt-2 transition-opacity ${isLast && retryConnector ? '' : 'sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100'}`}>
        {content && !content.startsWith('<div class="media-container"') && <DownloadAnswer content={content} />}
        {onBranch && <button className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors" onClick={onBranch} title="Branch from here" aria-label="Branch from here"><GitBranch size={16}/></button>}
        {onArtifact && <button className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors" onClick={onArtifact} title="Open as artifact" aria-label="Open as artifact"><PanelsTopLeft size={16}/></button>}
        {versions && versions.length > 1 && (
          <div className="flex items-center gap-1 px-2 sm:px-3 py-1 bg-white/20 text-white rounded-lg text-xs sm:text-sm">
            <button
              onClick={() => onVersionChange(currentVersion - 1)}
              disabled={currentVersion === 0}
              className="hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed px-1 rounded"
            >
              ←
            </button>
            <span className="text-xs">{currentVersion + 1}/{versions.length}</span>
            <button
              onClick={() => onVersionChange(currentVersion + 1)}
              disabled={currentVersion === versions.length - 1}
              className="hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed px-1 rounded"
            >
              →
            </button>
          </div>
        )}
        {isLast && (
          <button
            onClick={onRegenerate}
            className="flex items-center gap-1 px-2 sm:px-3 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs sm:text-sm"
          >
            <RefreshCw className="w-3 sm:w-4 h-3 sm:h-4" />
            {retryConnector ? 'Retry connector task' : <>
              <span className="hidden sm:inline">Regenerate</span>
              <span className="sm:hidden">Regen</span>
            </>}
          </button>
        )}
        <button
          onClick={onCopy}
          className="flex items-center gap-1 px-2 sm:px-3 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs sm:text-sm"
        >
          {isCopied ? <Check className="w-3 sm:w-4 h-3 sm:h-4" /> : <Copy className="w-3 sm:w-4 h-3 sm:h-4" />}
          {isCopied ? 'Copied' : 'Copy'}
        </button>
      </div>
    );
  }

  return null;
};
