import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, AudioLines, Archive, FileImage, FileText, FileVideo, File,
  Search, Upload, ChevronRight, X, ScanText, Presentation, BookOpen, Layers3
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
type ToolItem = { title: string; detail: string; category: Category; icon: typeof File; popular?: boolean };

const categories = [
  { id: 'image', title: 'Изображения', subtitle: 'JPG, PNG, WEBP, SVG', icon: FileImage },
  { id: 'document', title: 'Документы', subtitle: 'PDF, DOCX, TXT, XLSX', icon: FileText },
  { id: 'audio', title: 'Аудио', subtitle: 'MP3, WAV, FLAC, M4A', icon: AudioLines },
  { id: 'video', title: 'Видео', subtitle: 'MP4, MOV, WEBM, MKV', icon: FileVideo },
  { id: 'archive', title: 'Архивы', subtitle: 'ZIP, 7Z, TAR', icon: Archive },
  { id: 'other', title: 'Другие форматы', subtitle: 'Книги, презентации и другое', icon: Layers3 },
] as const;

const tools: ToolItem[] = [
  { title: 'Изображение в JPG', detail: 'PNG, WEBP, HEIC → JPG', category: 'image', icon: FileImage, popular: true },
  { title: 'Изображение в PNG', detail: 'JPG, WEBP, SVG → PNG', category: 'image', icon: FileImage, popular: true },
  { title: 'Сжать изображение', detail: 'Уменьшить размер без лишнего качества', category: 'image', icon: FileImage, popular: true },
  { title: 'Изменить размер', detail: 'Уменьшить разрешение изображения', category: 'image', icon: FileImage },
  { title: 'PDF в Word', detail: 'PDF → DOCX', category: 'document', icon: FileText, popular: true },
  { title: 'Word в PDF', detail: 'DOCX → PDF', category: 'document', icon: FileText, popular: true },
  { title: 'Объединить PDF', detail: 'Собрать несколько файлов в один', category: 'document', icon: FileText },
  { title: 'Разделить PDF', detail: 'Извлечь нужные страницы', category: 'document', icon: FileText },
  { title: 'MP3 в WAV', detail: 'Преобразование аудиоформатов', category: 'audio', icon: AudioLines },
  { title: 'Видео в MP4', detail: 'Преобразование видеоформатов', category: 'video', icon: FileVideo },
  { title: 'Распаковать ZIP', detail: 'Извлечь файлы из архива', category: 'archive', icon: Archive },
  { title: 'OCR — распознать текст', detail: 'Извлечь текст из скана или изображения', category: 'document', icon: ScanText },
  { title: 'EPUB в PDF', detail: 'Преобразование электронных книг', category: 'other', icon: BookOpen },
  { title: 'PPTX в PDF', detail: 'Преобразование презентаций', category: 'other', icon: Presentation },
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
  const [notice, setNotice] = useState('');
  const [activeTool, setActiveTool] = useState<ToolItem | null>(null);
  const [processedUrl, setProcessedUrl] = useState('');
  const [processedName, setProcessedName] = useState('');
  const [quality, setQuality] = useState(0.82);
  const [resizeWidth, setResizeWidth] = useState(1600);
  const [processing, setProcessing] = useState(false);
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
    setProcessedUrl('');
    setProcessedName('');
    setActiveTool(effectiveTool);
    if (effectiveTool.category !== 'image') {
      setNotice('Этот формат обработки пока не реализован. Сейчас доступны операции с изображениями.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setNotice('Для этой операции нужен файл изображения.');
      return;
    }
    setNotice('Файл готов. Нажмите «Обработать и отправить».');
  };

  const processFile = async (file: File, tool: ToolItem) => {
    if (processing) return;
    if (tool.category !== 'image' || !file.type.startsWith('image/')) {
      setNotice('Выберите поддерживаемое изображение.');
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
      const isPng = tool.title.includes('PNG');
      const isJpg = tool.title.includes('JPG');
      const outputType = isPng ? 'image/png' : isJpg ? 'image/jpeg' :
        isCompress ? 'image/webp' :
        isResize && ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ? file.type : 'image/webp';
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
    <header className="topbar">
      <a className="brand" href="#" aria-label="Filoop"><span className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 11.5h8.5a4.5 4.5 0 0 1 0 9H15a4.5 4.5 0 0 0 0 9h8.5" /><path d="M24 20.5h-8.5a4.5 4.5 0 0 1 0-9H17a4.5 4.5 0 0 0 0-9H8.5" /></svg></span><span className="brand-name">filoop</span></a>
      <div className="top-actions"><span className="system-status"><i/> SYSTEM ONLINE <b>V.01</b></span></div>
    </header>

    <main>
      <section className="hero">
        <div className="hero-copy">
          <div className="terminal-kicker"><span className="terminal-prompt">&gt;</span><span>FILOOP / FILE SYSTEM</span><i>READY</i></div>
          <h1>Конвертер<br/><span>файлов.</span></h1>
        </div>
        <div className="upload-card" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); chooseFile(e.dataTransfer.files[0]); }}>
          <div className="upload-icon"><Upload size={25}/></div>
          <h2>Выберите файл</h2>
          <button className="primary-btn" onClick={() => inputRef.current?.click()}><Upload size={17}/> Выбрать файл</button>
          <input ref={inputRef} type="file" accept={activeTool?.category === 'image' ? 'image/*' : undefined} hidden onChange={e => { chooseFile(e.target.files?.[0]); e.currentTarget.value = ''; }}/>
          <div className="upload-foot">INPUT LIMIT <span>//</span> 45 MB</div>
          {selectedFile && <div className="file-selected"><File size={16}/><span>{selectedFile.name}</span><button onClick={() => {setSelectedFile(null);setNotice('');setProcessedUrl('');}} aria-label="Убрать файл"><X size={15}/></button></div>}
          {activeTool && <div className="active-operation"><b>{activeTool.title}</b><span>{activeTool.detail}</span></div>}
          {activeTool?.category === 'image' && selectedFile && <div className="image-options">
            {activeTool.title.toLowerCase().includes('сжать') && <label>Качество <strong>{Math.round(quality * 100)}%</strong><input type="range" min="0.2" max="1" step="0.05" value={quality} onChange={e => setQuality(Number(e.target.value))}/></label>}
            {activeTool.title.toLowerCase().includes('размер') && <label>Максимальная ширина <strong>{resizeWidth} px</strong><input type="range" min="320" max="3000" step="80" value={resizeWidth} onChange={e => setResizeWidth(Number(e.target.value))}/></label>}
            <button className="primary-btn process-btn" disabled={processing} onClick={() => processFile(selectedFile, activeTool!)}>{processing ? 'Обработка…' : 'Обработать и отправить'}</button>
          </div>}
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
          {categories.map(cat => { const Icon = cat.icon; return <button key={cat.id} className={active === cat.id ? 'category-card category-active' : 'category-card'} onClick={() => setActive(active === cat.id ? 'all' : cat.id as Category)}><span className="category-icon"><Icon size={22}/></span><span className="category-text"><b>{cat.title}</b><small>{cat.subtitle}</small></span><ChevronRight size={17} className="category-arrow"/></button>; })}
        </div>
      </section>

      <section className="section tools-section" id="tools">
        <div className="tools-title"><div><h2>{active === 'all' ? 'Инструменты' : categories.find(c => c.id === active)?.title}</h2></div><button className="text-btn" onClick={() => setActive('all')}>Все</button></div>
        <div className="tool-grid">{visibleTools.map((tool, i) => {const Icon = tool.icon; return <button className="tool-card" key={tool.title} onClick={() => {pendingToolRef.current = null;setActiveTool(tool);setProcessedUrl('');setProcessedName('');setNotice(selectedFile ? (selectedFile.type.startsWith('image/') && tool.category === 'image' ? 'Инструмент выбран. Нажмите «Обработать и отправить».' : 'Для этого инструмента выбранный файл не подходит или операция пока недоступна.') : 'Инструмент выбран. Теперь нажмите «Выбрать файл» вверху.');window.scrollTo({top:0,behavior:'smooth'});}}><span className="tool-icon"><Icon size={20}/></span><span className="tool-content"><b>{tool.title}</b><small>{tool.detail}</small></span><ArrowRight size={17} className="tool-arrow"/></button>;})}</div>
        {visibleTools.length === 0 && <div className="empty-state">Ничего не найдено. Попробуйте другое название.</div>}
      </section>


    </main>

  </div>;
}