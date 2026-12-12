import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight, AudioLines, Archive, FileImage, FileText, FileVideo, File,
  Search, Upload, Clock3, Star, ShieldCheck, Zap, ChevronRight, X,
  Menu, Settings2, ScanText, Presentation, BookOpen, Layers3
} from 'lucide-react';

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
  const [active, setActive] = useState<Category>('all');
  const [query, setQuery] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notice, setNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const visibleTools = useMemo(() => tools.filter(tool =>
    (active === 'all' || tool.category === active) &&
    (tool.title.toLowerCase().includes(query.toLowerCase()) || tool.detail.toLowerCase().includes(query.toLowerCase()))
  ), [active, query]);

  const chooseFile = (file?: File) => {
    if (!file) return;
    setSelectedFile(file);
    setNotice('Файл выбран. Подключение обработки добавим следующим этапом.');
  };

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-mark"><Layers3 size={21}/></span><span>filoop<span className="brand-dot">.</span></span></a>
      <nav className={mobileMenu ? 'nav nav-open' : 'nav'}>
        <a className="nav-active" href="#tools">Инструменты</a>
        <a href="#categories">Форматы</a>
        <a href="#how">Как это работает</a>
      </nav>
      <div className="top-actions"><button className="icon-btn" aria-label="Настройки"><Settings2 size={19}/></button><button className="menu-btn" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Меню"><Menu/></button><button className="history-btn"><Clock3 size={16}/> История</button></div>
    </header>

    <main>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot"/> ВСЁ ДЛЯ ВАШИХ ФАЙЛОВ</div>
          <h1>Файлы. Форматы.<br/><span>Всё просто.</span></h1>
          <p>Конвертируйте, сжимайте и редактируйте файлы в одном месте. Без сложных программ и лишних действий.</p>
          <div className="hero-points"><span><ShieldCheck size={15}/> Просто и удобно</span><span><Zap size={15}/> Быстрые инструменты</span></div>
        </div>
        <div className="upload-card" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); chooseFile(e.dataTransfer.files[0]); }}>
          <div className="upload-icon"><Upload size={25}/></div>
          <h2>Перетащите файл сюда</h2>
          <p>или выберите его на устройстве</p>
          <button className="primary-btn" onClick={() => inputRef.current?.click()}><Upload size={17}/> Выбрать файл</button>
          <input ref={inputRef} type="file" hidden onChange={e => chooseFile(e.target.files?.[0])}/>
          <div className="upload-foot">Файлы до 100 МБ <span>·</span> Поддержка разных форматов</div>
          {selectedFile && <div className="file-selected"><File size={16}/><span>{selectedFile.name}</span><button onClick={() => {setSelectedFile(null);setNotice('');}} aria-label="Убрать файл"><X size={15}/></button></div>}
          {notice && <div className="notice">{notice}</div>}
        </div>
        <div className="hero-orb orb-one"/><div className="hero-orb orb-two"/>
      </section>

      <section className="trust-row"><div><ShieldCheck/><span><b>Безопасная обработка</b><small>Временное хранение файлов</small></span></div><div><Zap/><span><b>Просто начать</b><small>Без установки программ</small></span></div><div><Star/><span><b>Много инструментов</b><small>В одном приложении</small></span></div></section>

      <section className="section" id="categories">
        <div className="section-heading"><div><div className="eyebrow">НАВЕДИТЕ ПОРЯДОК</div><h2>Что нужно сделать?</h2><p>Выберите категорию или найдите нужный инструмент.</p></div>
          <label className="search-box"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Найти инструмент..."/>{query && <button onClick={() => setQuery('')}><X size={15}/></button>}</label>
        </div>
        <div className="category-grid">
          {categories.map(cat => { const Icon = cat.icon; return <button key={cat.id} className={active === cat.id ? 'category-card category-active' : 'category-card'} onClick={() => setActive(active === cat.id ? 'all' : cat.id as Category)}><span className="category-icon"><Icon size={22}/></span><span className="category-text"><b>{cat.title}</b><small>{cat.subtitle}</small></span><ChevronRight size={17} className="category-arrow"/></button>; })}
        </div>
      </section>

      <section className="section tools-section" id="tools">
        <div className="tools-title"><div><div className="eyebrow">ПОЛЕЗНОЕ ПОД РУКОЙ</div><h2>{active === 'all' ? 'Популярные инструменты' : categories.find(c => c.id === active)?.title}</h2></div><button className="text-btn" onClick={() => setActive('all')}>Все инструменты <ArrowRight size={16}/></button></div>
        <div className="tool-grid">{visibleTools.map((tool, i) => {const Icon = tool.icon; return <button className="tool-card" key={tool.title} onClick={() => {setNotice('Сначала выберите файл для операции «'+tool.title+'».');inputRef.current?.click();}}><span className="tool-icon"><Icon size={20}/></span><span className="tool-content"><b>{tool.title}</b><small>{tool.detail}</small></span><ArrowRight size={17} className="tool-arrow"/></button>;})}</div>
        {visibleTools.length === 0 && <div className="empty-state">Ничего не найдено. Попробуйте другое название.</div>}
      </section>

      <section className="bottom-banner" id="how"><div className="banner-icon"><Zap size={23}/></div><div><h3>Работа с файлами без лишней суеты</h3><p>Выберите инструмент, загрузите файл и получите готовый результат.</p></div><button onClick={() => window.scrollTo({top:0,behavior:'smooth'})}>Начать <ArrowRight size={16}/></button></section>
    </main>
    <footer><a className="brand footer-brand" href="#"><span className="brand-mark"><Layers3 size={18}/></span><span>filoop<span className="brand-dot">.</span></span></a><span>Удобные инструменты для ваших файлов.</span><span>© 2026 Filoop</span></footer>
  </div>;
}