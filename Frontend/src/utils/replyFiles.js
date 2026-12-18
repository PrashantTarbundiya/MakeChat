export function answerText(text) {
  return text.trim().replace(/\[FILE_GENERATING\]/g, '')
    .replace(/\[(?:[A-Z_]*)?DOWNLOAD:\s*\{[\s\S]*?\}\s*\]/gi, '')
    .replace(/\[(?:[A-Z_]+)?DOWNLOAD:[^\]]+\]/gi, '')
    .replace(/\[Could not save the \S+ file\. Use Download on this answer to export it again\.\]$/, '')
    .trim();
}

const api = import.meta.env?.VITE_API_URL || '';

export async function exportReply(text, format) {
  const content = answerText(text);
  if (!content) throw new Error('This answer has no text to export.');
  if (!['docx', 'pdf'].includes(format)) {
    return new Blob([content], { type: format === 'md' ? 'text/markdown' : 'text/plain' });
  }
  const token = localStorage.getItem('token');
  if (!token) throw new Error('Sign in to export Word and PDF files.');
  const response = await fetch(api + '/api/upload/export', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ content, format }),
  });
  if (response.status === 401) throw new Error('Sign in again to download this file.');
  if (!response.ok) throw new Error('Export failed. Try again or choose Markdown.');
  return checkDocument(await response.blob(), format);
}

async function checkDocument(blob, format) {
  if (!blob.size) throw new Error('Empty file.');
  const signature = format === 'pdf' ? '%PDF-' : format === 'docx' ? 'PK\u0003\u0004' : null;
  if (signature && await blob.slice(0, signature.length).text() !== signature)
    throw new Error('The downloaded document is invalid.');
  return blob;
}

export async function fileBlob({ url, filename, content, type, size, source }) {
  const format = filename?.split('.').pop()?.toLowerCase();
  const path = typeof url === 'string' && url.match(/\/api\/upload\/download\/([a-f\d]{24})(?:[?#]|$)/i);
  const rebuild = source && ['docx', 'pdf'].includes(format);
  try {
    let blob;
    if (url || (typeof content === 'string' && content.startsWith('data:'))) {
      let target = url || content;
      if (path) target = api + '/api/upload/download/' + path[1];
      else if (/^https:\/\/res\.cloudinary\.com\//i.test(target))
        target = api + '/api/upload/proxy?url=' + encodeURIComponent(target);
      else if (!/^(https:\/\/|data:|blob:)/i.test(target)) throw new Error('Unsupported file link.');
      const response = await fetch(target);
      if (!response.ok) throw new Error(response.status === 404 ? 'File expired. Export the answer again.' : 'Download failed.');
      blob = await response.blob();
      if (path && size && Number(size) !== blob.size) throw new Error('Incomplete download.');
    } else if (typeof content === 'string' && ['pdf', 'docx'].includes(format)) {
      const bytes = Uint8Array.from(atob(content.replace(/\s/g, '')), char => char.charCodeAt(0));
      blob = new Blob([bytes], { type });
    } else {
      if (content == null) throw new Error('Missing file data.');
      blob = content instanceof Blob ? content : new Blob([content], { type });
    }
    return await checkDocument(blob, format);
  } catch (error) {
    if (rebuild && (!url || path)) return exportReply(source, format);
    throw error;
  }
}

export function saveBlob(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (filename || 'download').replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
