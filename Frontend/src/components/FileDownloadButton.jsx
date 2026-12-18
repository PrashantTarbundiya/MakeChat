import React from 'react';
import { fileBlob, saveBlob } from '../utils/replyFiles.js';
import { Download, FileText, FileSpreadsheet, FileCode, File, Image, Archive, FileJson, Code2, Database, Settings } from 'lucide-react';

const FileIcon = ({ type = '' }) => {
  const safeType = (typeof type === 'string' ? type : '').toLowerCase();

  // Documents
  if (safeType.includes('pdf')) return <FileText className="w-4 h-4 text-red-400" />;
  if (safeType.includes('word') || safeType.includes('document') || safeType.includes('docx'))
    return <FileText className="w-4 h-4 text-blue-400" />;

  // Spreadsheets
  if (safeType.includes('excel') || safeType.includes('spreadsheet') || safeType.includes('xlsx') || safeType.includes('csv') || safeType.includes('tsv'))
    return <FileSpreadsheet className="w-4 h-4 text-emerald-400" />;

  // Data formats
  if (safeType.includes('json') || safeType.includes('jsonl') || safeType.includes('ndjson'))
    return <FileJson className="w-4 h-4 text-yellow-400" />;
  if (safeType.includes('xml') || safeType.includes('yaml') || safeType.includes('toml') || safeType.includes('ini'))
    return <Code2 className="w-4 h-4 text-orange-400" />;
  if (safeType.includes('sql') || safeType.includes('database'))
    return <Database className="w-4 h-4 text-purple-400" />;

  // Programming languages
  if (safeType.includes('javascript') || safeType.includes('python') || safeType.includes('java') ||
    safeType.includes('cpp') || safeType.includes('typescript') || safeType.includes('golang') ||
    safeType.includes('rust') || safeType.includes('ruby') || safeType.includes('php') ||
    safeType.includes('dart') || safeType.includes('kotlin') || safeType.includes('swift') ||
    safeType.includes('groovy') || safeType.includes('csharp'))
    return <Code2 className="w-4 h-4 text-cyan-400" />;

  // Web & Configuration
  if (safeType.includes('html') || safeType.includes('xhtml') || safeType.includes('astro'))
    return <FileCode className="w-4 h-4 text-pink-400" />;
  if (safeType.includes('css') || safeType.includes('scss') || safeType.includes('less'))
    return <FileCode className="w-4 h-4 text-blue-300" />;
  if (safeType.includes('graphql') || safeType.includes('gql'))
    return <Code2 className="w-4 h-4 text-fuchsia-400" />;
  if (safeType.includes('dockerfile') || safeType.includes('makefile') || safeType.includes('env') || safeType.includes('properties'))
    return <Settings className="w-4 h-4 text-gray-300" />;

  // Archives
  if (safeType.includes('zip') || safeType.includes('compressed') || safeType.includes('tar') || safeType.includes('gz'))
    return <Archive className="w-4 h-4 text-amber-400" />;

  // Images
  if (safeType.includes('image') || safeType.includes('svg') || safeType.includes('png') || safeType.includes('jpeg') || safeType.includes('jpg'))
    return <Image className="w-4 h-4 text-purple-400" />;

  // Text/Markup
  if (safeType.includes('markdown') || safeType.includes('latex') || safeType.includes('text') || safeType.includes('plain'))
    return <FileText className="w-4 h-4 text-gray-300" />;

  return <File className="w-4 h-4 text-gray-400" />;
};

export const FileDownloadButton = ({ filename, type = 'text/plain', content, url, size, description, source }) => {
  const [downloading, setDownloading] = React.useState(false);
  const [error, setError] = React.useState('');
  const extension = filename?.split('.').pop()?.toUpperCase() || 'FILE';

  async function handleAction(event, forceDownload = false) {
    event.stopPropagation();
    if (downloading) return;
    setError('');
    setDownloading(true);
    try {
      const blob = await fileBlob({ filename, type, url, size, content, source });
      if (!forceDownload && /^(application\/pdf|image\/(png|jpeg|webp|gif))$/i.test(blob.type)) {
        const preview = URL.createObjectURL(blob);
        const tab = window.open('about:blank', '_blank');
        if (tab) {
          tab.opener = null;
          tab.location.replace(preview);
          setTimeout(() => URL.revokeObjectURL(preview), 60000);
          return;
        }
        URL.revokeObjectURL(preview);
      }
      saveBlob(blob, filename);
    } catch (err) {
      setError(err.message || 'Download failed. Please retry.');
    } finally {
      setDownloading(false);
    }
  }

  const formatSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      onClick={(e) => handleAction(e, false)}
      onKeyDown={e => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          handleAction(e);
        }
      }}
      role="button"
      tabIndex={0}
      className="group relative flex items-center gap-3 w-full sm:w-fit min-w-0 max-w-full sm:max-w-[480px] p-[2px] rounded-[24px] overflow-hidden transition-all duration-500 hover:-translate-y-1 cursor-pointer shadow-[0_8px_30px_rgb(0,0,0,0.4)] border border-black/50 hover:shadow-2xl hover:shadow-blue-900/40 z-0 isolate bg-black/40 backdrop-blur-xl"
      title={`Open ${filename}`}
    >
      {/* Animated gradient border background (hidden by default, glowing on hover) */}
      <div className="absolute inset-0 bg-gradient-to-r from-white/10 to-white/5 group-hover:from-blue-500/80 group-hover:via-purple-500/80 group-hover:to-pink-500/80 transition-all duration-500 -z-10"></div>

      {/* Inner background to create the border effect padding */}
      <div className="relative flex items-start sm:items-center gap-4 w-full h-full p-3.5 rounded-[22px] bg-[#16171ae6] backdrop-blur-3xl group-hover:bg-[#111214f2] transition-colors duration-500 overflow-hidden text-left shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">

        {/* Soft inner glow on hover */}
        <div className="absolute -top-10 -left-10 w-32 h-32 bg-blue-500/20 blur-[40px] rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none"></div>

        <div className="relative flex items-center justify-center w-12 h-12 rounded-[16px] bg-gradient-to-br from-white/10 to-white/5 border border-white/10 shadow-inner group-hover:scale-105 transition-transform duration-500 shrink-0 mt-0.5 sm:mt-0">
          <FileIcon type={type} />
        </div>

        <div className="flex-1 min-w-0 pr-1 flex flex-col justify-center gap-1.5">
          <div className="text-[14px] font-semibold text-gray-100 break-words leading-tight group-hover:text-transparent group-hover:bg-clip-text group-hover:bg-gradient-to-r group-hover:from-blue-200 group-hover:to-purple-200 transition-all duration-300 block">
            {filename || 'File'}
          </div>
          {error && <span role="alert" className="text-xs text-red-300">{error}</span>}
          {description && (
            <div className="text-[12px] text-gray-400 break-words leading-snug tracking-wide block">{description}</div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-gray-300 font-medium mt-0.5">
            <span className="uppercase tracking-wider px-2 py-[2px] rounded border border-white/5 bg-white/5 shadow-sm">{extension}</span>
            {size && <span className="opacity-80 flex items-center gap-1.5"><div className="w-[4px] h-[4px] rounded-full bg-gray-500"></div>{formatSize(size)}</span>}
          </div>
        </div>

        <div className="relative flex flex-col items-center justify-center shrink-0 pr-1 pt-1 sm:pt-0">
          <button
            onClick={(e) => handleAction(e, true)}
            disabled={downloading}
            title={`Download ${filename}`}
            className="flex items-center justify-center w-10 h-10 rounded-full bg-white/5 hover:bg-gradient-to-tr hover:from-blue-600 hover:to-indigo-500 text-gray-300 hover:text-white border border-white/10 hover:border-transparent transition-all duration-300 disabled:opacity-50 cursor-pointer shadow-md hover:shadow-[0_0_20px_rgba(59,130,246,0.6)]"
          >
            {downloading ? (
              <div className="w-4 h-4 border-[2px] border-white/20 border-t-white rounded-full animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FileDownloadButton;
