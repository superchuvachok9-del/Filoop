import { useEffect, useMemo, useRef, useState } from 'react';
import { convertTextOrArchive } from './converters';
import {
  ArrowRight, File, Search, Upload, ChevronRight, X
} from 'lucide-react';

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        initData?: string;
        enableClosingConfirmation?: () => void;
        colorScheme?: 'light' | 'dark';
        themeParams?: { bg_color?: string; text_color?: string; button_color?: string };
      };
    };
  }
}

type Category = 'all' | 'image' | 'document' | 'audio' | 'video' | 'archive' | 'other';
type IconKind = 'image' | 'document' | 'audio' | 'video' | 'archive' | 'layers' | 'scan' | 'book' | 'presentation';
type ToolItem = { title: string; detail: string; category: Category; icon: IconKind; popular?: boolean };

function FiloopIcon({ kind }: { kind: IconKind }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'square' as const, strokeLinejoin: 'miter' as const };
  const shapes: Record<IconKind, React.ReactNode> = {
    image: <><path d="M5 7h14l4 4v10H5z"/><path d="M19 7v4h4"/><circle cx="10" cy="12" r="1.5"/><path d="m7 18 4-4 3 3 2-2 3 3"/></>,
    document: <><path d="M6 4h10l4 4v16H6z"/><path d="M16 4v5h4M9 13h8M9 17h8M9 21h5"/></>,
    audio: <><path d="M5 10v4M9 6v12M13 3v18M17 7v14M21 10v4"/></>,
    video: <><path d="M4 6h16v14H4z"/><path d="m10 10 5 3-5 3zM20 11l4-3v10l-4-3"/></>,
    archive: <><path d="M5 6h18v16H5zM4 4h20v3H4z"/><path d="M12 9v3h4v-3M12 16h4"/></>,
    layers: <><path d="m13 4 9 5-9 5-9-5zM4 13l9 5 9-5M4 17l9 5 9-5"/></>,
    scan: <><path d="M5 9V5h4M19 5h4v4M23 17v4h-4M9 21H5v-4"/><path d="M9 10h10M9 14h7M9 18h5"/></>,
    book: <><path d="M4 6q5-2 9 1v15q-4-3-9-1zM22 6q-5-2-9 1v15q4-3 9-1z"/></>,
    presentation: <><path d="M4 5h18v13H4zM13 18v4M9 22h8"/><path d="m8 14 3-4 3 3 3-5"/></>
  };
  return <svg className={`filoop-icon icon-${kind}`} viewBox="0 0 28 28" width="23" height="23" aria-hidden="true" {...common}>{shapes[kind]}</svg>;
}

const categories = [
  { id: 'image', title: 'Изображения', subtitle: 'JPG, PNG, WEBP, SVG', icon: 'image' },
  { id: 'document', title: 'Документы', subtitle: 'PDF, DOCX, XLSX, TXT, HTML, JSON, CSV', icon: 'document' },
  { id: 'audio', title: 'Аудио', subtitle: 'MP3, WAV, FLAC — скоро', icon: 'audio' },
  { id: 'video', title: 'Видео', subtitle: 'MP4, MOV, WEBM — скоро', icon: 'video' },
  { id: 'archive', title: 'Архивы', subtitle: 'ZIP, GZIP, TAR', icon: 'archive' },
  { id: 'other', title: 'Другие форматы', subtitle: 'EPUB, DOCX, PDF — скоро', icon: 'layers' },
] as const;

const tools: ToolItem[] = [
  { title: 'Изображение в JPG', detail: 'PNG, WEBP → JPG', category: 'image', icon: 'image', popular: true },
  { title: 'Изображение в PNG', detail: 'JPG, WEBP → PNG', category: 'image', icon: 'image', popular: true },
  { title: 'Изображение в WEBP', detail: 'JPG, PNG → WEBP', category: 'image', icon: 'image' },
  { title: 'Сжать изображение', detail: 'Уменьшить размер файла', category: 'image', icon: 'image', popular: true },
  { title: 'Изменить размер', detail: 'Изменить ширину изображения', category: 'image', icon: 'image' },
  { title: 'JSON форматировать', detail: 'Сделать JSON читаемым', category: 'document', icon: 'document', popular: true },
  { title: 'JSON сжать', detail: 'Убрать лишние пробелы в JSON', category: 'document', icon: 'document' },
  { title: 'CSV в JSON', detail: 'Таблица CSV → массив JSON', category: 'document', icon: 'document', popular: true },
  { title: 'JSON в CSV', detail: 'Массив JSON → таблица CSV', category: 'document', icon: 'document' },
  { title: 'TXT в HTML', detail: 'Обернуть текст в HTML-документ', category: 'document', icon: 'document' },
  { title: 'HTML в TXT', detail: 'Извлечь обычный текст из HTML', category: 'document', icon: 'document' },
  { title: 'PDF объединить', detail: 'Объединить несколько PDF в один', category: 'document', icon: 'document' },
  { title: 'PDF разделить', detail: 'Каждую страницу сохранить в ZIP', category: 'document', icon: 'document' },
  { title: 'PDF повернуть', detail: 'Повернуть все страницы на 90°', category: 'document', icon: 'document' },
  { title: 'DOCX в HTML', detail: 'Извлечь текст и форматирование из Word', category: 'document', icon: 'document' },
  { title: 'DOCX в TXT', detail: 'Извлечь обычный текст из Word', category: 'document', icon: 'document' },
  { title: 'XLSX в CSV', detail: 'Первый лист таблицы → CSV', category: 'document', icon: 'document' },
  { title: 'XLSX в JSON', detail: 'Первый лист таблицы → JSON', category: 'document', icon: 'document' },
  { title: 'CSV в XLSX', detail: 'Преобразовать CSV в таблицу Excel', category: 'document', icon: 'document' },
  { title: 'ZIP создать', detail: 'Упаковать несколько файлов в архив', category: 'archive', icon: 'archive', popular: true },
  { title: 'GZIP сжать', detail: 'Сжать файл в формат .gz', category: 'archive', icon: 'archive', popular: true },
  { title: 'GZIP распаковать', detail: 'Извлечь файл из .gz', category: 'archive', icon: 'archive' },
  { title: 'ZIP в TAR', detail: 'Преобразовать ZIP-архив в TAR', category: 'archive', icon: 'archive' },
  { title: 'TAR в ZIP', detail: 'Преобразовать TAR или TAR.GZ в ZIP', category: 'archive', icon: 'archive' },
];

export default function App() {
  useEffect(() => {
    const telegram = window.Telegram?.WebApp;
    if (!telegram) return;
    telegram.ready();
    telegram.expand();
  }, []);
  const [active, setActive] = useState<Category>('all');
  const [query, setQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState('');
  const [activeTool, setActiveTool] = useState<ToolItem | null>(null);
  const [processedUrl, setProcessedUrl] = useState('');
  const [processedName, setProcessedName] = useState('');
  const [quality, setQuality] = useState(0.82);
  const [resizeWidth, setResizeWidth] = useState(1600);
  const [processing, setProcessing] = useState(false);
  const [outputFormat, setOutputFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const pendingToolRef = useRef<ToolItem | null | false>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const visibleTools = useMemo(() => tools.filter(tool =>
    (active === 'all' || tool.category === active) &&
    (tool.title.toLowerCase().includes(query.toLowerCase()) || tool.detail.toLowerCase().includes(query.toLowerCase()))
  ), [active, query]);

  const chooseFile = (file?: File) => {
    if (!file) return;
    const requestedTool = pendingToolRef.current === false ? null : pendingToolRef.current ?? activeTool;
    pendingToolRef.current = null;
    const effectiveTool = requestedTool ?? tools[0];
    setSelectedFile(file);
    setSelectedFiles([file]);
    setProcessedUrl('');
    setProcessedName('');
    setActiveTool(effectiveTool);
    setOutputFormat(effectiveTool.title.includes('PNG') ? 'png' : effectiveTool.title.includes('JPG') ? 'jpg' : 'webp');
    if (effectiveTool.category === 'image' && !file.type.startsWith('image/')) {
      setNotice('Для этой операции нужен файл изображения.');
      return;
    }
    setNotice('Файл готов. Нажмите «Обработать и отправить».');
  };

  const processFile = async (file: File, tool: ToolItem) => {
    if (processing) return;
    if (tool.category !== 'image') {
      setProcessing(true);
      setNotice('Обработка файла…');
      setProcessedUrl('');
      setProcessedName('');
      try {
        const output = await convertTextOrArchive(file, tool.title, selectedFiles.length ? selectedFiles : [file]);
        setProcessedName(output.fileName);
        setProcessedUrl(URL.createObjectURL(output.blob));
        const initData = window.Telegram?.WebApp?.initData;
        if (!initData) {
          setNotice('Файл готов. Откройте Filoop через Telegram, чтобы отправить его боту, или скачайте результат ниже.');
          return;
        }
        if (output.blob.size > 45 * 1024 * 1024) {
          setNotice('Результат больше лимита отправки 45 МБ. Скачайте его ниже.');
          return;
        }
        setNotice('Файл готов. Отправляем его в чат с ботом…');
        const formData = new FormData();
        formData.append('file', output.blob, output.fileName);
        formData.append('initData', initData);
        const response = await fetch('/api/send-result', { method: 'POST', body: formData });
        const result = await response.json().catch(() => ({})) as { error?: string; ok?: boolean };
        if (!response.ok || !result.ok) throw new Error(result.error || 'Не удалось отправить файл в Telegram.');
        setNotice(`Готово! Файл «${output.fileName}» отправлен в чат с @Filoop_bot.`);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Не удалось обработать файл.');
      } finally {
        setProcessing(false);
      }
      return;
    }
    if (!file.type.startsWith('image/')) {
      setNotice('Для этой операции нужен файл изображения.');
      return;
    }
    setProcessing(true);
    setNotice('');
    setProcessedUrl('');
    setProcessedName('');
    let sourceUrl = '';
    try {
      sourceUrl = URL.createObjectURL(file);
      const image = new Image();
      image.src = sourceUrl;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Браузер не смог открыть этот формат изображения. Попробуйте JPG, PNG или WEBP.'));
      });

      const isResize = tool.title.toLowerCase().includes('размер');
      const isCompress = tool.title.toLowerCase().includes('сжать');
      const outputType = outputFormat === 'png' ? 'image/png' : outputFormat === 'jpg' ? 'image/jpeg' : 'image/webp';
      const ratio = isResize && image.width > resizeWidth ? resizeWidth / image.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Не удалось подготовить изображение.');
      if (outputType === 'image/jpeg') {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(result => result ? resolve(result) : reject(new Error('Не удалось создать готовый файл.')), outputType, isCompress ? quality : undefined);
      });
      const extension = outputType === 'image/jpeg' ? 'jpg' : outputType === 'image/png' ? 'png' : 'webp';
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'filoop-image';
      const outputName = `${baseName}.${extension}`;
      setProcessedName(outputName);
      setProcessedUrl(URL.createObjectURL(blob));

      const initData = window.Telegram?.WebApp?.initData;
      if (!initData) {
        setNotice(`Файл обработан (${canvas.width} × ${canvas.height}), но для отправки в чат откройте Filoop через Telegram. Можно скачать результат ниже.`);
        return;
      }

      if (blob.size > 45 * 1024 * 1024) {
        setNotice('Файл обработан, но он больше 45 МБ и не может быть отправлен через бота. Скачайте результат ниже.');
        return;
      }

      setNotice('Файл обработан. Отправляем его в чат с ботом…');
      const formData = new FormData();
      formData.append('file', blob, outputName);
      formData.append('initData', initData);
      const response = await fetch('/api/send-result', { method: 'POST', body: formData });
      const result = await response.json().catch(() => ({})) as { error?: string; ok?: boolean };
      if (!response.ok || !result.ok) {
        throw new Error(result.error || 'Не удалось отправить файл в Telegram. Результат можно скачать ниже.');
      }
      setNotice(`Готово! Файл «${outputName}» отправлен в чат с @Filoop_bot.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось обработать файл.');
    } finally {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      setProcessing(false);
    }
  };

  return <div className="app-shell">
    <main>
      <section className="hero">
        <div className="hero-copy">
          <div className="terminal-kicker"><span className="terminal-prompt">&gt;</span><span>FILE CONVERSION TOOL</span></div>
          <h1>Конвертер<span>.</span></h1>
        </div>
        <div className="upload-card" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); chooseFile(e.dataTransfer.files[0]); }}>
          <div className="upload-icon"><Upload size={25}/></div>
          <h2>Выберите файл</h2>
          <button className="primary-btn" onClick={() => inputRef.current?.click()}><Upload size={17}/> Выбрать файл</button>
          <input ref={inputRef} type="file" accept={activeTool?.category === 'image' ? 'image/*' : undefined} multiple={activeTool?.title === 'ZIP создать' || activeTool?.title === 'PDF объединить'} hidden onChange={e => {
            const files = Array.from(e.target.files || []);
            if (files.length && (activeTool?.title === 'ZIP создать' || activeTool?.title === 'PDF объединить')) {
              setSelectedFiles(files); setSelectedFile(files[0]); setProcessedUrl(''); setProcessedName('');
              setNotice(`Выбрано файлов: ${files.length}. Нажмите «Обработать и отправить».`);
            } else chooseFile(files[0]);
            e.currentTarget.value = '';
          }}/>
          <div className="upload-foot">INPUT LIMIT <span>//</span> 45 MB</div>
          {selectedFile && <div className="file-selected"><File size={16}/><span>{selectedFile.name}{selectedFiles.length > 1 ? ` + ещё ${selectedFiles.length - 1}` : ''}</span><button onClick={() => {setSelectedFile(null);setSelectedFiles([]);setNotice('');setProcessedUrl('');}} aria-label="Убрать файл"><X size={15}/></button></div>}
          {selectedFile && selectedFile.type.startsWith('image/') && activeTool?.category === 'image' && <div className="format-select-row"><label htmlFor="output-format">Формат на выходе</label><select id="output-format" value={outputFormat} onChange={e => {setOutputFormat(e.target.value as 'jpg' | 'png' | 'webp');setProcessedUrl('');setNotice('Формат изменён. Нажмите «Обработать и отправить».');}}><option value="jpg">JPG</option><option value="png">PNG</option><option value="webp">WEBP</option></select></div>}
          {activeTool?.category === 'image' && selectedFile && <div className="image-options">
            {activeTool.title.toLowerCase().includes('сжать') && <label>Качество <strong>{Math.round(quality * 100)}%</strong><input type="range" min="0.2" max="1" step="0.05" value={quality} onChange={e => setQuality(Number(e.target.value))}/></label>}
            {activeTool.title.toLowerCase().includes('размер') && <label>Максимальная ширина <strong>{resizeWidth} px</strong><input type="range" min="320" max="3000" step="80" value={resizeWidth} onChange={e => setResizeWidth(Number(e.target.value))}/></label>}
            <button className="primary-btn process-btn" disabled={processing} onClick={() => processFile(selectedFile, activeTool!)}>{processing ? 'Обработка…' : 'Обработать и отправить'}</button>
          </div>}
          {selectedFile && activeTool && activeTool.category !== 'image' && <button className="primary-btn process-btn" disabled={processing} onClick={() => processFile(selectedFile, activeTool)}>{processing ? 'Обработка…' : 'Обработать и отправить'}</button>}
          {notice && <div className="notice">{notice}</div>}
          {processedUrl && <a className="download-btn" href={processedUrl} download={processedName}>Скачать результат <ArrowRight size={16}/></a>}
        </div>
        <div className="hero-orb orb-one"/><div className="hero-orb orb-two"/>
      </section>

      <section className="section" id="categories">
        <div className="section-heading"><div><h2>Форматы</h2></div>
          <label className="search-box"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Найти инструмент..."/>{query && <button onClick={() => setQuery('')}><X size={15}/></button>}</label>
        </div>
        <div className="category-grid">
          {categories.map(cat => { return <button key={cat.id} className={active === cat.id ? 'category-card category-active' : 'category-card'} onClick={() => setActive(active === cat.id ? 'all' : cat.id as Category)}><span className="category-icon"><FiloopIcon kind={cat.icon}/></span><span className="category-text"><b>{cat.title}</b><small>{cat.subtitle}</small></span><ChevronRight size={17} className="category-arrow"/></button>; })}
        </div>
      </section>

      <section className="section tools-section" id="tools">
        <div className="tools-title"><div><h2>{active === 'all' ? 'Инструменты' : categories.find(c => c.id === active)?.title}</h2></div><button className="text-btn" onClick={() => setActive('all')}>Все</button></div>
        <div className="tool-grid">{visibleTools.map((tool, i) => {return <button className="tool-card" key={tool.title} onClick={() => {pendingToolRef.current = null;setActiveTool(tool);setOutputFormat(tool.title.includes('PNG') ? 'png' : tool.title.includes('JPG') ? 'jpg' : 'webp');setProcessedUrl('');setProcessedName('');setNotice(selectedFile ? 'Инструмент выбран. Нажмите «Обработать и отправить».' : 'Инструмент выбран. Теперь нажмите «Выбрать файл» вверху.');window.scrollTo({top:0,behavior:'smooth'});}}><span className="tool-icon"><FiloopIcon kind={tool.icon}/></span><span className="tool-content"><b>{tool.title}</b><small>{tool.detail}</small></span><ArrowRight size={17} className="tool-arrow"/></button>;})}</div>
        {visibleTools.length === 0 && <div className="empty-state">Ничего не найдено. Попробуйте другое название.</div>}
      </section>


    </main>

  </div>;
}