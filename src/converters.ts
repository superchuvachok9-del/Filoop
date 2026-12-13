import { gunzipSync, gzipSync, unzipSync, zipSync } from 'fflate';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth/mammoth.browser';
import { degrees, PDFDocument } from 'pdf-lib';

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


function tarString(value: string, length: number): Uint8Array {
  const output = new Uint8Array(length);
  output.set(new TextEncoder().encode(value).slice(0, length));
  return output;
}

function makeTar(entries: Record<string, Uint8Array>): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const [rawName, data] of Object.entries(entries)) {
    const name = rawName.replace(/\\\\/g, '/').split('/').filter(part => part && part !== '.' && part !== '..').join('/');
    if (!name) continue;
    const header = new Uint8Array(512);
    const nameBytes = new TextEncoder().encode(name);
    if (nameBytes.length > 100) throw new Error('В TAR поддерживаются имена файлов длиной до 100 байт.');
    header.set(nameBytes, 0);
    header.set(tarString('0000644\\0', 8), 100);
    header.set(tarString('0000000\\0', 8), 108);
    header.set(tarString('0000000\\0', 8), 116);
    header.set(tarString(data.length.toString(8).padStart(11, '0') + '\\0', 12), 124);
    header.set(tarString('00000000000\\0', 12), 136);
    header.fill(32, 148, 156);
    header[156] = 48;
    header.set(tarString('ustar\\0', 6), 257);
    header.set(tarString('00', 2), 263);
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    header.set(tarString(checksum.toString(8).padStart(6, '0') + '\\0 ', 8), 148);
    blocks.push(header);
    blocks.push(data);
    const padding = (512 - (data.length % 512)) % 512;
    if (padding) blocks.push(new Uint8Array(padding));
  }
  blocks.push(new Uint8Array(1024));
  const total = blocks.reduce((sum, block) => sum + block.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const block of blocks) { output.set(block, offset); offset += block.length; }
  return output;
}

function readTar(bytes: Uint8Array): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const decoder = new TextDecoder();
  let offset = 0;
  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    if (header.every(value => value === 0)) break;
    const rawName = decoder.decode(header.subarray(0, 100)).replace(/\\0.*$/, '');
    const prefix = decoder.decode(header.subarray(345, 500)).replace(/\\0.*$/, '');
    const name = (prefix ? prefix + '/' : '') + rawName;
    const sizeText = decoder.decode(header.subarray(124, 136)).replace(/\\0.*$/, '').trim();
    const size = Number.parseInt(sizeText || '0', 8);
    const type = header[156];
    if (!Number.isFinite(size) || size < 0 || offset + 512 + size > bytes.length) throw new Error('Архив TAR повреждён или имеет неподдерживаемую структуру.');
    const safeName = name.replace(/\\\\/g, '/').split('/').filter(part => part && part !== '.' && part !== '..').join('/');
    if ((type === 0 || type === 48) && safeName) files[safeName] = bytes.slice(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (!Object.keys(files).length) throw new Error('В TAR-архиве не найдено файлов.');
  return files;
}
\nexport async function convertTextOrArchive(file: File, operation: string, files: File[] = [file]): Promise<ConversionOutput> {
  const base = file.name.replace(/\.[^.]+$/, '') || 'filoop-file';
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const text = await file.text();

  if (operation === 'ZIP в TAR') {
    if (extension !== 'zip') throw new Error('Выберите ZIP-архив.');
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
    const tar = makeTar(entries);
    return { blob: new Blob([tar], { type: 'application/x-tar' }), fileName: `${base}.tar` };
  }

  if (operation === 'TAR в ZIP') {
    if (!['tar', 'gz', 'tgz'].includes(extension)) throw new Error('Выберите TAR, TAR.GZ или TGZ-архив.');
    let bytes = new Uint8Array(await file.arrayBuffer());
    if (extension === 'gz' || extension === 'tgz') bytes = gunzipSync(bytes);
    const entries = readTar(bytes);
    const archive = zipSync(entries, { level: 6 });
    return { blob: new Blob([archive], { type: 'application/zip' }), fileName: `${base}.zip` };
  }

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

  if (operation === 'XLSX в CSV' || operation === 'XLSX в JSON') {
    if (!['xlsx', 'xls', 'xlsm'].includes(extension)) throw new Error('Выберите таблицу XLSX, XLS или XLSM.');
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!firstSheet) throw new Error('В таблице нет листов.');
    if (operation === 'XLSX в CSV') {
      const csv = XLSX.utils.sheet_to_csv(firstSheet);
      return { blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName: `${base}.csv` };
    }
    const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: null });
    return { blob: new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json;charset=utf-8' }), fileName: `${base}.json` };
  }

  if (operation === 'CSV в XLSX') {
    if (extension !== 'csv') throw new Error('Для этой операции выберите файл CSV.');
    const workbook = XLSX.read(text, { type: 'string' });
    const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    return { blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName: `${base}.xlsx` };
  }

  if (operation === 'DOCX в HTML' || operation === 'DOCX в TXT') {
    if (extension !== 'docx') throw new Error('Выберите документ DOCX. Старый формат DOC не поддерживается.');
    const arrayBuffer = await file.arrayBuffer();
    if (operation === 'DOCX в HTML') {
      const result = await mammoth.convertToHtml({ arrayBuffer });
      const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${escapeHtml(base)}</title></head><body>${result.value}</body></html>`;
      return { blob: new Blob([html], { type: 'text/html;charset=utf-8' }), fileName: `${base}.html` };
    }
    const result = await mammoth.extractRawText({ arrayBuffer });
    return { blob: new Blob([result.value], { type: 'text/plain;charset=utf-8' }), fileName: `${base}.txt` };
  }

  if (operation === 'PDF повернуть') {
    if (extension !== 'pdf') throw new Error('Для этой операции выберите файл PDF.');
    const pdf = await PDFDocument.load(await file.arrayBuffer());
    pdf.getPages().forEach(page => page.setRotation(degrees((page.getRotation().angle + 90) % 360)));
    const bytes = await pdf.save();
    return { blob: new Blob([bytes], { type: 'application/pdf' }), fileName: `${base}-rotated.pdf` };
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
