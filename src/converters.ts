import { gunzipSync, gzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';

export type ConversionOutput = {
  blob: Blob;
  fileName: string;
};

function csvToRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(item => item.some(value => value.length));
}

function rowsToCsv(rows: string[][]): string {
  return rows.map(row => row.map(value => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(',')).join('\r\n');
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] || char);
}

export async function convertTextOrArchive(file: File, operation: string, files: File[] = [file]): Promise<ConversionOutput> {
  const base = file.name.replace(/\.[^.]+$/, '') || 'filoop-file';
  const extension = file.name.split('.').pop()?.toLowerCase() || '';

  if (operation === 'ZIP создать') {
    if (files.length === 0) throw new Error('Выберите хотя бы один файл для архива.');
    const entries: Record<string, Uint8Array> = {};
    for (const item of files) {
      const safeName = item.name.replace(/[\\/\\0]/g, '_').replace(/^\\.+/, '') || 'file';
      let name = safeName;
      let suffix = 2;
      while (entries[name]) {
        const dot = safeName.lastIndexOf('.');
        name = dot > 0 ? `${safeName.slice(0, dot)}-${suffix++}${safeName.slice(dot)}` : `${safeName}-${suffix++}`;
      }
      entries[name] = new Uint8Array(await item.arrayBuffer());
    }
    const archive = zipSync(entries, { level: 6 });
    return { blob: new Blob([archive.slice().buffer as ArrayBuffer], { type: 'application/zip' }), fileName: 'filoop-archive.zip' };
  }

  if (operation === 'PDF объединить') {
    if (files.length < 2) throw new Error('Выберите минимум два PDF-файла для объединения.');
    const merged = await PDFDocument.create();
    for (const item of files) {
      if (!item.name.toLowerCase().endsWith('.pdf')) throw new Error('Для объединения выберите только PDF-файлы.');
      const source = await PDFDocument.load(await item.arrayBuffer());
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach(page => merged.addPage(page));
    }
    const bytes = await merged.save();
    return { blob: new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), fileName: 'merged.pdf' };
  }

  if (operation === 'PDF разделить') {
    if (extension !== 'pdf') throw new Error('Для этой операции выберите файл PDF.');
    const source = await PDFDocument.load(await file.arrayBuffer());
    const pageFiles: Record<string, Uint8Array> = {};
    for (let index = 0; index < source.getPageCount(); index++) {
      const single = await PDFDocument.create();
      const [page] = await single.copyPages(source, [index]);
      single.addPage(page);
      const pageBytes = await single.save();
      pageFiles[`page-${String(index + 1).padStart(3, '0')}.pdf`] = new Uint8Array(pageBytes);
    }
    const archive = zipSync(pageFiles, { level: 0 });
    return { blob: new Blob([archive.slice().buffer as ArrayBuffer], { type: 'application/zip' }), fileName: `${base}-pages.zip` };
  }

  if (operation === 'GZIP сжать') {
    const compressed = gzipSync(new Uint8Array(await file.arrayBuffer()), { level: 6 });
    return { blob: new Blob([compressed.slice().buffer as ArrayBuffer], { type: 'application/gzip' }), fileName: `${file.name}.gz` };
  }

  if (operation === 'GZIP распаковать') {
    if (extension !== 'gz' && extension !== 'gzip') throw new Error('Для распаковки выберите файл .gz или .gzip.');
    try {
      const unpacked = gunzipSync(new Uint8Array(await file.arrayBuffer()));
      const outputName = file.name.replace(/\.(gz|gzip)$/i, '') || 'unpacked-file';
      return { blob: new Blob([unpacked.slice().buffer as ArrayBuffer]), fileName: outputName };
    } catch {
      throw new Error('Не удалось распаковать GZIP. Возможно, файл повреждён.');
    }
  }

  const text = await file.text();
  if (operation === 'JSON форматировать' || operation === 'JSON сжать') {
    if (extension !== 'json') throw new Error('Для этой операции выберите файл JSON.');
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('Файл содержит некорректный JSON.'); }
    const result = JSON.stringify(parsed, null, operation === 'JSON форматировать' ? 2 : 0);
    return { blob: new Blob([result], { type: 'application/json;charset=utf-8' }), fileName: `${base}.json` };
  }

  if (operation === 'CSV в JSON') {
    if (extension !== 'csv') throw new Error('Для этой операции выберите файл CSV.');
    const rows = csvToRows(text);
    if (rows.length < 1) throw new Error('CSV-файл пуст.');
    const headers = rows[0].map((value, index) => value || `column_${index + 1}`);
    const data = rows.slice(1).map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
    return { blob: new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }), fileName: `${base}.json` };
  }

  if (operation === 'JSON в CSV') {
    if (extension !== 'json') throw new Error('Для этой операции выберите файл JSON.');
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('Файл содержит некорректный JSON.'); }
    if (!Array.isArray(parsed) || parsed.length === 0 || typeof parsed[0] !== 'object' || parsed[0] === null) {
      throw new Error('Для JSON → CSV нужен непустой массив объектов.');
    }
    const headers = Array.from(new Set(parsed.flatMap(item => Object.keys(item as Record<string, unknown>))));
    const rows = [headers, ...parsed.map(item => headers.map(key => {
      const value = (item as Record<string, unknown>)[key];
      return value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    }))];
    return { blob: new Blob([rowsToCsv(rows)], { type: 'text/csv;charset=utf-8' }), fileName: `${base}.csv` };
  }

  if (operation === 'TXT в HTML') {
    if (!['txt', 'md'].includes(extension)) throw new Error('Выберите текстовый файл TXT или MD.');
    const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${escapeHtml(base)}</title></head><body><pre style="white-space:pre-wrap;font:16px/1.6 sans-serif">${escapeHtml(text)}</pre></body></html>`;
    return { blob: new Blob([html], { type: 'text/html;charset=utf-8' }), fileName: `${base}.html` };
  }

  if (operation === 'HTML в TXT') {
    if (extension !== 'html' && extension !== 'htm') throw new Error('Для этой операции выберите файл HTML.');
    const parsed = new DOMParser().parseFromString(text, 'text/html');
    parsed.querySelectorAll('script,style,noscript').forEach(node => node.remove());
    const plain = (parsed.body.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { blob: new Blob([plain], { type: 'text/plain;charset=utf-8' }), fileName: `${base}.txt` };
  }

  throw new Error('Этот инструмент пока не поддерживается.');
}
