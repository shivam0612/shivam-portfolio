import {
  Fragment,
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

type Entry = {
  id: string;
  title: string;
  content: string;
  category: string;
  entryDate: string;
  updatedAt: string;
};
type Meta = {
  total: number;
  categories: { name: string; count: number }[];
  latest: string | null;
  suggestedCategories: string[];
};

const API = '/api/journal';
const DEFAULT_CATEGORIES = [
  'Daily Thoughts',
  'Personal Memories',
  'Life Experiences',
  'Goals & Dreams',
  'Inspirational Thoughts',
  'Important Letters',
  'Other',
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(API + path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || 'Request failed.');
  return body as T;
}

function dateText(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
}

function localDateTime(value: Date): string {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function JournalContent({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let quote: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(
        <p key={blocks.length}>
          {paragraph.map((line, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {renderInlineMarkdown(line)}
            </Fragment>
          ))}
        </p>,
      );
      paragraph = [];
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      flushParagraph();
      blocks.push(
        <blockquote key={blocks.length}>
          {quote.map((line, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {renderInlineMarkdown(line)}
            </Fragment>
          ))}
        </blockquote>,
      );
      quote = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      flushParagraph();
      blocks.push(
        <ul key={blocks.length}>
          {list.map((line, i) => (
            <li key={i}>{renderInlineMarkdown(line)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (/^>\s?/.test(line)) {
      flushList();
      flushParagraph();
      quote.push(line.replace(/^>\s?/, ''));
    } else if (/^[-*]\s+/.test(line)) {
      flushQuote();
      flushParagraph();
      list.push(line.replace(/^[-*]\s+/, ''));
    } else if (/^#{1,3}\s+/.test(line)) {
      flushQuote();
      flushList();
      flushParagraph();
      const level = Math.min(line.match(/^#+/)?.[0].length ?? 2, 3);
      const heading = line.replace(/^#{1,3}\s+/, '');
      blocks.push(
        level === 1 ? (
          <h3 key={blocks.length}>{renderInlineMarkdown(heading)}</h3>
        ) : level === 2 ? (
          <h4 key={blocks.length}>{renderInlineMarkdown(heading)}</h4>
        ) : (
          <h5 key={blocks.length}>{renderInlineMarkdown(heading)}</h5>
        ),
      );
    } else if (!line.trim()) {
      flushQuote();
      flushList();
      flushParagraph();
    } else {
      flushQuote();
      flushList();
      paragraph.push(line);
    }
  }
  flushQuote();
  flushList();
  flushParagraph();
  return (
    <div className="journal-content">
      {blocks.length ? (
        blocks
      ) : (
        <p className="journal-content__empty">This entry has no written content.</p>
      )}
    </div>
  );
}

function JournalBackgroundObjects() {
  return (
    <div className="journal-floaters" aria-hidden="true">
      <span className="journal-floater journal-floater--blue" />
      <span className="journal-floater journal-floater--red" />
      <span className="journal-floater journal-floater--yellow" />
      <span className="journal-floater journal-floater--green" />
      <span className="journal-floater journal-floater--ring" />
      <span className="journal-floater journal-floater--diamond" />
      <span className="journal-floater journal-floater--blue" />
      <span className="journal-floater journal-floater--red" />
      <span className="journal-floater journal-floater--yellow" />
      <span className="journal-floater journal-floater--green" />
      <span className="journal-floater journal-floater--ring" />
      <span className="journal-floater journal-floater--diamond" />
      <span className="journal-floater journal-floater--blue" />
      <span className="journal-floater journal-floater--red" />
      <span className="journal-floater journal-floater--yellow" />
      <span className="journal-floater journal-floater--green" />
    </div>
  );
}

type ModelViewerElement = HTMLElement & {
  availableAnimations?: string[];
  animationName?: string | null;
  currentTime?: number;
  play?: () => void;
  pause?: () => void;
};

function JournalBird() {
  const [position, setPosition] = useState({ x: 18, y: 68, direction: 1 });
  const [behaviour, setBehaviour] = useState<'walking' | 'flying' | 'resting' | 'pecking'>('walking');
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [chase, setChase] = useState(false);
  const target = useRef({ x: 18, y: 68 });
  const modelRef = useRef<ModelViewerElement | null>(null);

  useEffect(() => {
    if (!customElements.get('model-viewer')) {
      const existing = document.querySelector('script[data-journal-model-viewer]');
      if (!existing) {
        const script = document.createElement('script');
        script.type = 'module';
        script.src = 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.1.0/model-viewer.min.js';
        script.dataset.journalModelViewer = 'true';
        document.head.appendChild(script);
      }
    }
  }, []);

  const playBehaviour = useCallback(() => {
    const model = modelRef.current;
    if (!model) return;
    if (paused || hidden) {
      model.pause?.();
      return;
    }

    const animations = model.availableAnimations ?? [];
    const patterns: Record<typeof behaviour, RegExp> = {
      walking: /walk/i,
      flying: /fly|flight/i,
      resting: /idle|rest|stand/i,
      pecking: /peck/i,
    };
    const selected = animations.find((name) => patterns[behaviour].test(name))
      ?? animations.find((name) => /idle|walk/i.test(name))
      ?? animations[0];

    if (selected) {
      model.animationName = selected;
      model.currentTime = 0;
      model.play?.();
    }
  }, [behaviour, hidden, paused]);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    model.addEventListener('load', playBehaviour);
    if (model.availableAnimations?.length) playBehaviour();
    return () => model.removeEventListener('load', playBehaviour);
  }, [playBehaviour]);

  useEffect(() => {
    if (paused || hidden) {
      modelRef.current?.pause?.();
      return;
    }
    playBehaviour();
  }, [paused, hidden, playBehaviour]);

  useEffect(() => {
    if (paused || hidden) return;
    let nextBehaviour: ReturnType<typeof setTimeout>;
    const chooseNext = () => {
      const roll = Math.random();
      const next = roll < 0.62 ? 'walking' : roll < 0.77 ? 'pecking' : roll < 0.9 ? 'flying' : 'resting';
      setBehaviour(next);
      if (!chase && next !== 'resting') {
        target.current = {
          x: 7 + Math.random() * 82,
          y: 18 + Math.random() * 66,
        };
      }
      nextBehaviour = setTimeout(chooseNext, 4200 + Math.random() * 6800);
    };
    nextBehaviour = setTimeout(chooseNext, 2800);
    const movement = window.setInterval(() => {
      if (behaviour === 'resting') return;
      setPosition((current) => {
        const dx = target.current.x - current.x;
        const dy = target.current.y - current.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 1.1) return current;
        const speed = behaviour === 'flying' ? 0.48 : 0.19;
        const step = Math.min(speed, distance);
        return {
          x: current.x + (dx / distance) * step,
          y: current.y + (dy / distance) * step,
          direction: dx < 0 ? -1 : 1,
        };
      });
    }, 45);
    return () => {
      clearTimeout(nextBehaviour);
      clearInterval(movement);
    };
  }, [paused, hidden, behaviour, chase]);

  useEffect(() => {
    if (!chase || paused || hidden) return;
    const follow = (event: PointerEvent) => {
      target.current = {
        x: Math.min(91, Math.max(5, (event.clientX / window.innerWidth) * 100)),
        y: Math.min(84, Math.max(12, (event.clientY / window.innerHeight) * 100)),
      };
      setBehaviour('flying');
    };
    window.addEventListener('pointermove', follow);
    return () => window.removeEventListener('pointermove', follow);
  }, [chase, paused, hidden]);

  if (hidden) {
    return (
      <button className="journal-bird__restore" onClick={() => setHidden(false)} aria-label="Show journal bird">
        🪶
      </button>
    );
  }

  return (
    <div className="journal-bird-layer" aria-label="Interactive 3D rock ptarmigan companion">
      <div
        className={`journal-bird journal-bird--${behaviour}`}
        style={{ left: `${position.x}vw`, top: `${position.y}vh`, '--bird-direction': position.direction } as React.CSSProperties}
        onPointerDown={() => {
          setBehaviour('pecking');
          target.current = { x: 50 + (Math.random() - 0.5) * 18, y: 58 + (Math.random() - 0.5) * 12 };
        }}
      >
        {createElement('model-viewer', {
          ref: modelRef,
          src: '/models/rock-ptarmigan.glb',
          alt: 'Animated 3D white rock ptarmigan with a red eye comb and feathered feet',
          'camera-orbit': '0deg 72deg 1.25m',
          'camera-target': '0m 0.12m 0m',
          'field-of-view': '28deg',
          'interaction-prompt': 'none',
          'shadow-intensity': '0.55',
          exposure: '1.05',
          'disable-zoom': true,
          'disable-pan': true,
          'touch-action': 'pan-y',
          loading: 'eager',
          autoplay: true,
        })}
        <span className="journal-bird__thought" aria-live="polite">
          {behaviour === 'flying' ? 'Taking a little flight' : behaviour === 'pecking' ? 'Peck, peck!' : behaviour === 'resting' ? 'Resting quietly' : ''}
        </span>
      </div>
      <div className="journal-bird__controls">
        <span className="journal-bird__label">Rock ptarmigan</span>
        <button onClick={() => setPaused((value) => !value)} aria-label={paused ? 'Resume bird' : 'Pause bird'}>
          {paused ? '▶' : 'Ⅱ'}
        </button>
        <button className={chase ? 'is-active' : ''} onClick={() => setChase((value) => !value)} aria-label="Toggle bird follows cursor">
          ◎
        </button>
        <button onClick={() => setHidden(true)} aria-label="Hide bird">×</button>
        <a href="https://vinish.dev/free-3d-models/arctic-animals" target="_blank" rel="noreferrer" className="journal-bird__credit">
          3D model by vinish.dev · CC BY 4.0
        </a>
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      onLogin();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="journal-login">
      <JournalBackgroundObjects />
      <JournalBird />
      <div className="journal-login__card">
        <span className="journal-mark">
          <BookOpen size={25} />
        </span>
        <p className="journal-eyebrow">PRIVATE SPACE</p>
        <h1>Your journal.</h1>
        <p className="journal-muted">
          A quiet place for thoughts, memories and the moments worth keeping.
        </p>
        <form onSubmit={submit} className="journal-form">
          <label>
            Username
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              maxLength={64}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              maxLength={256}
            />
          </label>
          {error && (
            <p className="journal-error" role="alert">
              {error}
            </p>
          )}
          <button className="journal-primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Unlock journal'}
          </button>
        </form>
        <p className="journal-secure">
          <ShieldCheck size={15} /> Private · Owner access only
        </p>
      </div>
    </main>
  );
}

// prettier-ignore
export default function Journal() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [meta, setMeta] = useState<Meta>({
    total: 0,
    categories: [],
    latest: null,
    suggestedCategories: DEFAULT_CATEGORIES,
  });
  const [selected, setSelected] = useState<Entry | null>(null);
  const [viewing, setViewing] = useState<Entry | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('Daily Thoughts');
  const [entryDate, setEntryDate] = useState(localDateTime(new Date()));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaved = useRef('');

  const load = useCallback(async () => {
    const [list, summary] = await Promise.all([
      api<{ entries: Entry[] }>('/entries'),
      api<Meta>('/meta'),
    ]);
    setEntries(list.entries);
    setMeta(summary);
  }, []);

  useEffect(() => {
    let active = true;
    api('/auth/session')
      .then(async () => {
        if (!active) return;
        setAuthenticated(true);
        try {
          await load();
        } catch (error) {
          if (active) setStatus(error instanceof Error ? error.message : 'Could not load entries.');
        }
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  function handleLogin() {
    setAuthenticated(true);
    load().catch((error) =>
      setStatus(error instanceof Error ? error.message : 'Could not load entries.'),
    );
  }

  const editing = creating || Boolean(selected);

  const saveEntry = useCallback(
    async (quiet = false) => {
      if (!title.trim()) {
        if (!quiet) setStatus('Add a title before saving.');
        return;
      }
      if (saving) return;

      setSaving(true);
      if (!quiet) setStatus('');
      const payload = {
        title: title.trim(),
        content,
        category,
        entryDate: new Date(entryDate).toISOString(),
      };

      try {
        if (selected) {
          const result = await api<{ entry: Entry }>('/entries/' + selected.id, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          setSelected(result.entry);
        } else {
          const result = await api<{ entry: Entry }>('/entries', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          setSelected(result.entry);
          setCreating(false);
        }
        lastSaved.current = JSON.stringify(payload);
        setSavedAt(new Date().toISOString());
        await load();
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Could not save entry.');
      } finally {
        setSaving(false);
      }
    },
    [title, content, category, entryDate, selected, load, saving],
  );

  useEffect(() => {
    if (!authenticated || !editing || !title.trim()) return;

    const snapshot = JSON.stringify({
      title: title.trim(),
      content,
      category,
      entryDate: new Date(entryDate).toISOString(),
    });
    if (snapshot === lastSaved.current) return;

    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void saveEntry(true);
    }, 1200);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [title, content, category, entryDate, authenticated, editing, saveEntry]);

  function newEntry() {
    setViewing(null);
    lastSaved.current = '';
    setSelected(null);
    setCreating(true);
    setTitle('');
    setContent('');
    setCategory('Daily Thoughts');
    setEntryDate(localDateTime(new Date()));
    setSavedAt(null);
    setStatus('');
  }

  function openEntry(entry: Entry) {
    setViewing(entry);
    setSelected(null);
    setCreating(false);
    setStatus('');
    setConfirmDelete(false);
  }

  function editViewedEntry() {
    if (!viewing) return;
    const entry = viewing;
    setViewing(null);
    setSelected(entry);
    setCreating(false);
    setTitle(entry.title);
    setContent(entry.content);
    setCategory(entry.category);
    setEntryDate(localDateTime(new Date(entry.entryDate)));
    lastSaved.current = JSON.stringify({
      title: entry.title,
      content: entry.content,
      category: entry.category,
      entryDate: new Date(localDateTime(new Date(entry.entryDate))).toISOString(),
    });
    setSavedAt(entry.updatedAt);
    setStatus('');
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setAuthenticated(false);
      setEntries([]);
      setSelected(null);
      setViewing(null);
      setCreating(false);
    }
  }

  async function deleteEntry() {
    if (!selected) return;
    try {
      await api('/entries/' + selected.id, { method: 'DELETE' });
      setSelected(null);
      setCreating(false);
      setConfirmDelete(false);
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not delete entry.');
    }
  }

  function insertMarkdown(before: string, after = '') {
    const field = document.getElementById('journal-content') as HTMLTextAreaElement | null;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const selectedText = content.slice(start, end) || 'text';
    setContent(content.slice(0, start) + before + selectedText + after + content.slice(end));
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + before.length, start + before.length + selectedText.length);
    });
  }

  const visibleEntries = entries.filter(
    (entry) =>
      (!filter || entry.category === filter) &&
      (!query ||
        (entry.title + ' ' + entry.content).toLowerCase().includes(query.toLowerCase())),
  );
  const collections = [
    ...new Set([...meta.suggestedCategories, ...meta.categories.map((item) => item.name)]),
  ];

  if (authenticated === null) {
    return (
      <div className="journal-loading">
        <JournalBackgroundObjects />
        <JournalBird />
        Opening your private journal…
      </div>
    );
  }
  if (!authenticated) return <Login onLogin={handleLogin} />;

  return (
    <main className="journal-app">
      <JournalBackgroundObjects />
      <header className="journal-topbar">
        <a className="journal-brand" href="/">
          <span className="journal-mark">
            <BookOpen size={20} />
          </span>
          <span>
            Private Journal
            <small>PERSONAL ARCHIVE</small>
          </span>
        </a>
        <div className="journal-topbar__right">
          <span className="journal-private">
            <ShieldCheck size={15} /> PRIVATE
          </span>
          <button className="journal-logout" onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>

      <div className="journal-shell">
        <aside className="journal-sidebar">
          <div className="journal-sidebar__intro">
            <p className="journal-eyebrow">YOUR SPACE</p>
            <h1>
              Thoughts,
              <br />
              kept safe.
            </h1>
            <p className="journal-muted">
              A personal record of where you have been and where you are going.
            </p>
          </div>
          <button className="journal-primary journal-new" onClick={newEntry}>
            <Plus size={17} /> Write a new entry
          </button>
          <div className="journal-stat">
            <span>Entries saved</span>
            <strong>{meta.total}</strong>
          </div>
          <div className="journal-categories">
            <p className="journal-eyebrow">COLLECTIONS</p>
            <button className={!filter ? 'is-active' : ''} onClick={() => setFilter('')}>
              All entries <span>{meta.total}</span>
            </button>
            {collections.map((name) => (
              <button
                key={name}
                className={filter === name ? 'is-active' : ''}
                onClick={() => setFilter(name)}
              >
                {name}
                <span>{meta.categories.find((item) => item.name === name)?.count ?? 0}</span>
              </button>
            ))}
          </div>
          <p className="journal-sidebar__foot">Only you can access this space.</p>
        </aside>

        <section className="journal-main">
          {!editing && viewing ? (
            <article className="journal-reading">
              <button className="journal-back" onClick={() => setViewing(null)}>
                <ChevronLeft size={17} /> Back to Archives
              </button>
              <div className="journal-reading__paper">
                <div className="journal-reading__meta">
                  <span>{viewing.category}</span>
                  <time>{dateText(viewing.entryDate)}</time>
                </div>
                <h2>{viewing.title}</h2>
                <JournalContent content={viewing.content} />
              </div>
              <div className="journal-reading__actions">
                <button className="journal-secondary" onClick={() => setViewing(null)}>
                  <ChevronLeft size={16} /> Back to Archives
                </button>
                <button className="journal-primary" onClick={editViewedEntry}>
                  Edit Entry
                </button>
              </div>
            </article>
          ) : !editing ? (
            <>
              <div className="journal-heading">
                <div>
                  <p className="journal-eyebrow">THE ARCHIVE</p>
                  <h2>Your entries</h2>
                  <p className="journal-muted">
                    A timeline of the things you wanted to remember.
                  </p>
                </div>
                <div className="journal-count">
                  <CalendarDays size={17} /> {visibleEntries.length} shown
                </div>
              </div>

              <div className="journal-search">
                <Search size={18} />
                <input
                  placeholder="Search your thoughts…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>

              {status && (
                <p className="journal-error" role="alert">
                  {status}
                </p>
              )}

              {visibleEntries.length ? (
                <div className="journal-entry-list">
                  {visibleEntries.map((entry) => (
                    <button
                      className="journal-entry-card"
                      key={entry.id}
                      onClick={() => openEntry(entry)}
                    >
                      <div className="journal-entry-card__meta">
                        <span>{entry.category}</span>
                        <time>{dateText(entry.entryDate)}</time>
                      </div>
                      <h3>{entry.title}</h3>
                      <p>
                        {entry.content.replace(/[#*_>\n]/g, ' ').slice(0, 190) ||
                          'An empty page, waiting for words.'}
                      </p>
                      <span className="journal-entry-card__open">Open entry →</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="journal-empty">
                  <BookOpen size={28} />
                  <h3>
                    {query || filter ? 'No matching entries' : 'Your story starts here.'}
                  </h3>
                  <p>
                    {query || filter
                      ? 'Try another search or collection.'
                      : 'Create your first entry. It will be saved privately in your journal.'}
                  </p>
                  {!query && !filter && (
                    <button className="journal-primary" onClick={newEntry}>
                      <Plus size={16} /> Write your first entry
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <button
                className="journal-back"
                onClick={() => {
                  setSelected(null);
                  setViewing(null);
                  setCreating(false);
                  setStatus('');
                }}
              >
                <ChevronLeft size={17} /> Back to archive
              </button>

              <div className="journal-editor-head">
                <div>
                  <p className="journal-eyebrow">{selected ? 'EDIT YOUR ENTRY' : 'A NEW PAGE'}</p>
                  <h2>{selected ? 'Continue your story.' : 'What is on your mind?'}</h2>
                </div>
                {selected && (
                  <button
                    className="journal-delete"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete entry"
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>

              <div className="journal-editor">
                <input
                  className="journal-title-input"
                  placeholder="Give this entry a title…"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={160}
                />
                <div className="journal-editor__meta">
                  <label>
                    COLLECTION
                    <select value={category} onChange={(event) => setCategory(event.target.value)}>
                      {[...new Set([...collections, category])].map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    DATE &amp; TIME
                    <input
                      type="datetime-local"
                      value={entryDate}
                      onChange={(event) => setEntryDate(event.target.value)}
                    />
                  </label>
                </div>

                <div className="journal-toolbar">
                  <button type="button" onClick={() => insertMarkdown('**', '**')}>
                    <b>B</b>
                  </button>
                  <button type="button" onClick={() => insertMarkdown('*', '*')}>
                    <i>I</i>
                  </button>
                  <button type="button" onClick={() => insertMarkdown('## ')}>
                    H
                  </button>
                  <button type="button" onClick={() => insertMarkdown('\n- ')}>
                    • List
                  </button>
                  <button type="button" onClick={() => insertMarkdown('\n> ')}>
                    “ Quote
                  </button>
                  <span>Markdown supported</span>
                </div>

                <textarea
                  id="journal-content"
                  className="journal-writing"
                  placeholder="Begin wherever you are. Write freely…"
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  maxLength={50000}
                />
                <div className="journal-editor__footer">
                  <span>
                    {saving
                      ? 'Saving…'
                      : savedAt
                        ? 'Saved ' +
                          new Date(savedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Draft · not saved yet'}
                  </span>
                  <span>{content.length.toLocaleString()} / 50,000</span>
                </div>

                {status && (
                  <p className="journal-error" role="alert">
                    {status}
                  </p>
                )}

                <div className="journal-editor__actions">
                  <button
                    className="journal-secondary"
                    onClick={() => {
                      setSelected(null);
                      setCreating(false);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    className="journal-primary"
                    onClick={() => saveEntry(false)}
                    disabled={saving || !title.trim()}
                  >
                    <Check size={16} /> {saving ? 'Saving…' : 'Save entry'}
                  </button>
                </div>
                <p className="journal-autosave-note">
                  Changes are saved automatically while you write. Wait for the saved indicator
                  before closing this page.
                </p>
              </div>

              {confirmDelete && (
                <div className="journal-confirm">
                  <div>
                    <h3>Delete this entry?</h3>
                    <p>This permanently removes this journal entry.</p>
                    <div>
                      <button className="journal-secondary" onClick={() => setConfirmDelete(false)}>
                        Keep entry
                      </button>
                      <button className="journal-danger" onClick={deleteEntry}>
                        Delete permanently
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
