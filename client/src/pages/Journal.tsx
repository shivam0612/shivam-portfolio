import {
  Fragment,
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
  Mic,
  MicOff,
  Plus,
  Search,
  ShieldCheck,
  Share2,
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
type SharedEntry = {
  id: string;
  senderNote: string | null;
  sharedAt: string;
  readAt: string | null;
  revokedAt: string | null;
  savedAt?: string;
  entry: Entry;
  sender: { username: string };
  recipient: { username: string };
};
type ArchiveSection = 'private' | 'received' | 'sent' | 'saved';
type SpeechRecognitionAlternativeLike = {
  transcript: string;
};
type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
};
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

type Meta = {
  username: string;
  shareTarget: string | null;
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
    username: '',
    shareTarget: null,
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
  const [confirmViewedDelete, setConfirmViewedDelete] = useState(false);
  const [confirmSharedDelete, setConfirmSharedDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaved = useRef('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [speechLanguage, setSpeechLanguage] = useState('en-IN');
  const [listening, setListening] = useState(false);
  const [speechSupported] = useState(() => {
    const speechWindow = window as SpeechRecognitionWindow;
    return Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition);
  });
  const [interimTranscript, setInterimTranscript] = useState('');
  const [section, setSection] = useState<ArchiveSection>('private');
  const [receivedShares, setReceivedShares] = useState<SharedEntry[]>([]);
  const [sentShares, setSentShares] = useState<SharedEntry[]>([]);
  const [savedShares, setSavedShares] = useState<SharedEntry[]>([]);
  const [viewingShare, setViewingShare] = useState<SharedEntry | null>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [sharing, setSharing] = useState(false);
  const [notificationPreview, setNotificationPreview] = useState<SharedEntry | null>(null);
  const notificationDismissed = useRef(false);

  const load = useCallback(async () => {
    const [list, summary, received, sent, saved] = await Promise.all([
      api<{ entries: Entry[] }>('/entries'),
      api<Meta>('/meta'),
      api<{ shares: SharedEntry[] }>('/shares/received'),
      api<{ shares: SharedEntry[] }>('/shares/sent'),
      api<{ shares: SharedEntry[] }>('/shares/saved'),
    ]);
    setEntries(list.entries);
    setMeta(summary);
    setReceivedShares(received.shares);
    setSentShares(sent.shares);
    setSavedShares(saved.shares);
    const unread = received.shares.filter((share) => !share.readAt);
    if (unread.length && !notificationDismissed.current) {
      setNotificationPreview((current) => current ?? unread[0]!);
    } else if (!unread.length) {
      setNotificationPreview(null);
    }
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

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    const pollForSharedEntries = async () => {
      try {
        const result = await api<{ shares: SharedEntry[] }>('/shares/received?unread=true');
        if (!active || !result.shares.length) return;
        setReceivedShares((current) => {
          const pendingIds = new Set(result.shares.map((share) => share.id));
          return [
            ...result.shares,
            ...current.filter((share) => !pendingIds.has(share.id)),
          ];
        });
        if (!notificationDismissed.current) {
          setNotificationPreview((current) => current ?? result.shares[0]!);
        }
      } catch {
        // Notification polling is best-effort; the archive remains available on refresh.
      }
    };
    const interval = window.setInterval(() => void pollForSharedEntries(), 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [authenticated]);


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
    setSection('private');
    setViewingShare(null);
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
    setSection('private');
    setViewingShare(null);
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
      setViewingShare(null);
      setReceivedShares([]);
      setSentShares([]);
      setSavedShares([]);
      setNotificationPreview(null);
      setSection('private');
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

  async function deleteViewedEntry() {
    if (!viewing) return;
    try {
      await api('/entries/' + viewing.id, { method: 'DELETE' });
      setViewing(null);
      setConfirmViewedDelete(false);
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not delete entry.');
    }
  }

  async function deleteReceivedShare() {
    if (!viewingShare || viewingShare.recipient.username !== meta.username) return;
    try {
      await api('/shares/' + viewingShare.id + '/received', { method: 'DELETE' });
      setViewingShare(null);
      setConfirmSharedDelete(false);
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not delete shared entry.');
    }
  }


  async function openSharedShare(share: SharedEntry) {
    let openedShare = share;
    if (share.recipient.username === meta.username && !share.readAt) {
      try {
        await api('/shares/' + share.id + '/read', { method: 'POST' });
        openedShare = { ...share, readAt: new Date().toISOString() };
        setReceivedShares((current) =>
          current.map((item) => (item.id === share.id ? openedShare : item)),
        );
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Could not open shared entry.');
        return;
      }
    }
    setViewing(null);
    setViewingShare(openedShare);
    setSelected(null);
    setCreating(false);
    setNotificationPreview(null);
    notificationDismissed.current = false;
  }

  async function submitShare(event: FormEvent) {
    event.preventDefault();
    if (!viewing || sharing) return;
    setSharing(true);
    try {
      await api('/entries/' + viewing.id + '/share', {
        method: 'POST',
        body: JSON.stringify({ note: shareNote.trim() }),
      });
      setShareDialogOpen(false);
      setShareNote('');
      setStatus('Entry shared with ' + (meta.shareTarget ?? 'the other journal account') + '.');
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not share this entry.');
    } finally {
      setSharing(false);
    }
  }

  async function toggleSavedShare() {
    if (!viewingShare) return;
    const alreadySaved = savedShares.some((share) => share.id === viewingShare.id);
    try {
      await api('/shares/' + viewingShare.id + '/save', {
        method: alreadySaved ? 'DELETE' : 'POST',
      });
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not update the shared archive.');
    }
  }

  async function revokeShare(shareId: string) {
    try {
      await api('/shares/' + shareId, { method: 'DELETE' });
      if (viewingShare?.id === shareId) setViewingShare(null);
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not revoke sharing.');
    }
  }

  useEffect(() => () => recognitionRef.current?.abort(), []);

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const speechWindow = window as SpeechRecognitionWindow;
    const SpeechRecognitionConstructor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionConstructor) {
      setStatus('Voice typing is not supported in this browser. Please use a supported version of Chrome.');
      return;
    }
    const recognition = new SpeechRecognitionConstructor();
    recognition.lang = speechLanguage;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) finalText += transcript;
        else interimText += transcript;
      }
      if (finalText.trim()) {
        setContent((current) => current + (current && !/\s$/.test(current) ? ' ' : '') + finalText.trim());
      }
      setInterimTranscript(interimText);
    };
    recognition.onerror = (event) => {
      const messages: Record<string, string> = {
        'not-allowed': 'Microphone permission was denied. Allow microphone access in your browser settings.',
        'no-speech': 'No speech was detected. Please try again.',
        'audio-capture': 'No microphone was found. Connect or enable a microphone and try again.',
        'language-not-supported': 'This speech service does not support the selected language.',
        network: 'Speech recognition needs an internet connection. Please check your connection.',
      };
      setStatus(messages[event.error] ?? 'Voice typing stopped. Please try again.');
      setInterimTranscript('');
    };
    recognition.onend = () => {
      setListening(false);
      setInterimTranscript('');
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setStatus('');
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      setStatus('Could not start voice typing. Please try again.');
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
  const activeShares =
    section === 'received'
      ? receivedShares
      : section === 'sent'
        ? sentShares
        : savedShares;
  const sectionTitle =
    section === 'received'
      ? 'Received entries'
      : section === 'sent'
        ? 'Entries you shared'
        : 'Saved shared entries';

  if (authenticated === null) {
    return <div className="journal-loading"><JournalBackgroundObjects />Opening your private journal…</div>;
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
          <div className="journal-categories journal-archive-nav">
            <p className="journal-eyebrow">YOUR ARCHIVES</p>
            <button className={section === 'private' ? 'is-active' : ''} onClick={() => { setSection('private'); setViewing(null); setViewingShare(null); setFilter(''); }}>
              Private entries <span>{meta.total}</span>
            </button>
            <button className={section === 'received' ? 'is-active' : ''} onClick={() => { setSection('received'); setViewing(null); setViewingShare(null); }}>
              Received <span>{receivedShares.length}</span>
              {receivedShares.some((share) => !share.readAt) && <span className="journal-unread-dot" aria-label="Unread shared entries" />}
            </button>
            <button className={section === 'sent' ? 'is-active' : ''} onClick={() => { setSection('sent'); setViewing(null); setViewingShare(null); }}>
              Sent <span>{sentShares.length}</span>
            </button>
            <button className={section === 'saved' ? 'is-active' : ''} onClick={() => { setSection('saved'); setViewing(null); setViewingShare(null); }}>
              Saved <span>{savedShares.length}</span>
            </button>
          </div>
          {section === 'private' && <div className="journal-categories">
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
          </div>}
          <p className="journal-sidebar__foot">Private entries remain yours. Shared entries are read-only.</p>
        </aside>

        <section className="journal-main">
          {!editing && viewingShare ? (
            <article className="journal-reading">
              <button className="journal-back" onClick={() => setViewingShare(null)}>
                <ChevronLeft size={17} /> Back to {sectionTitle}
              </button>
              <div className="journal-reading__paper">
                <div className="journal-reading__meta">
                  <span>{viewingShare.entry.category}</span>
                  <time>{dateText(viewingShare.entry.entryDate)}</time>
                </div>
                <h2>{viewingShare.entry.title}</h2>
                <p className="journal-share-caption">
                  {viewingShare.sender.username === meta.username
                    ? 'Shared with ' + viewingShare.recipient.username
                    : 'Shared by ' + viewingShare.sender.username}
                </p>
                {viewingShare.senderNote && (
                  <aside className="journal-share-note">
                    <span>MESSAGE FROM {viewingShare.sender.username.toUpperCase()}</span>
                    <p>{viewingShare.senderNote}</p>
                  </aside>
                )}
                <JournalContent content={viewingShare.entry.content} />
              </div>
              <div className="journal-reading__actions">
                <button className="journal-secondary" onClick={() => setViewingShare(null)}>
                  <ChevronLeft size={16} /> Back to archive
                </button>
                {viewingShare.recipient.username === meta.username && (
                  <>
                    <button className="journal-primary" onClick={toggleSavedShare}>
                      {savedShares.some((share) => share.id === viewingShare.id)
                        ? 'Remove from Saved'
                        : 'Save to Shared Archive'}
                    </button>
                    <button className="journal-delete" onClick={() => setConfirmSharedDelete(true)}>
                      <Trash2 size={16} /> Delete shared entry
                    </button>
                  </>
                )}
                {viewingShare.sender.username === meta.username && !viewingShare.revokedAt && (
                  <button className="journal-delete" onClick={() => void revokeShare(viewingShare.id)}>
                    Revoke Sharing
                  </button>
                )}
              </div>
            </article>
          ) : !editing && viewing ? (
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
                {meta.shareTarget && (
                  <button
                    className="journal-secondary"
                    onClick={() => {
                      setShareNote('');
                      setShareDialogOpen(true);
                    }}
                  >
                    <Share2 size={16} /> Share with {meta.shareTarget}
                  </button>
                )}
                <button className="journal-delete" onClick={() => setConfirmViewedDelete(true)}>
                  <Trash2 size={16} /> Delete Entry
                </button>
                <button className="journal-primary" onClick={editViewedEntry}>
                  Edit Entry
                </button>
              </div>
            </article>
          ) : !editing && section !== 'private' ? (
            <>
              <div className="journal-heading">
                <div>
                  <p className="journal-eyebrow">THE SHARED ARCHIVE</p>
                  <h2>{sectionTitle}</h2>
                  <p className="journal-muted">
                    {section === 'received'
                      ? 'Entries shared with you. The original remains private to its author.'
                      : section === 'sent'
                        ? 'Entries you have shared with the other journal account.'
                        : 'A personal collection of shared entries you chose to keep.'}
                  </p>
                </div>
                <div className="journal-count">{activeShares.length} saved</div>
              </div>
              {activeShares.length ? (
                <div className="journal-entry-list">
                  {activeShares.map((share) => (
                    <article className="journal-share-card" key={share.id}>
                      <button className="journal-share-card__open" onClick={() => void openSharedShare(share)}>
                        <div className="journal-entry-card__meta">
                          <span>{share.entry.category}</span>
                          <time>{dateText(share.sharedAt)}</time>
                        </div>
                        <h3>{share.entry.title}</h3>
                        <p>
                          {section === 'sent'
                            ? 'To ' + share.recipient.username
                            : 'From ' + share.sender.username}
                          {share.senderNote ? ' · ' + share.senderNote : ''}
                        </p>
                        <span className="journal-entry-card__open">Open shared entry →</span>
                      </button>
                      {section === 'sent' && !share.revokedAt && (
                        <button className="journal-share-revoke" onClick={() => void revokeShare(share.id)}>
                          Revoke access
                        </button>
                      )}
                      {share.revokedAt && <span className="journal-share-revoked">Access revoked</span>}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="journal-empty">
                  <BookOpen size={28} />
                  <h3>Nothing here yet.</h3>
                  <p>
                    {section === 'received'
                      ? 'Shared entries from the other account will appear here.'
                      : section === 'sent'
                        ? 'Entries you share will appear here.'
                        : 'Save a received entry to keep it in this archive.'}
                  </p>
                </div>
              )}
            </>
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
                <div className="journal-voice-controls">
                  <label className="journal-voice-language">
                    <span>Speech language</span>
                    <select value={speechLanguage} onChange={(event) => setSpeechLanguage(event.target.value)} disabled={listening}>
                      <option value="en-IN">English</option>
                      <option value="gu-IN">ગુજરાતી</option>
                    </select>
                  </label>
                  <button type="button" className={listening ? 'journal-voice-button is-listening' : 'journal-voice-button'} onClick={toggleVoiceInput} disabled={!speechSupported} aria-pressed={listening}>
                    {listening ? <MicOff size={17} /> : <Mic size={17} />}
                    {listening ? 'Stop speaking' : 'Speak to type'}
                  </button>
                  <span className="journal-voice-hint">{listening ? 'Listening… speak naturally, then stop when finished.' : 'Your speech will be added to the writing area.'}</span>
                </div>
                {interimTranscript && <p className="journal-voice-interim" aria-live="polite">Recognizing: {interimTranscript}</p>}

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
                <div className="journal-confirm journal-delete-dialog">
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
      {confirmViewedDelete && viewing && (
        <div className="journal-confirm journal-delete-dialog">
          <div>
            <h3>Delete your entry?</h3>
            <p>This permanently deletes your original entry and removes any shares of it. This cannot be undone.</p>
            <div>
              <button className="journal-secondary" onClick={() => setConfirmViewedDelete(false)}>
                Cancel
              </button>
              <button className="journal-danger" onClick={() => void deleteViewedEntry()}>
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmSharedDelete && viewingShare && (
        <div className="journal-confirm journal-delete-dialog">
          <div>
            <h3>Delete this shared entry?</h3>
            <p>This removes the shared entry from your Received and Saved archives only. The original entry will remain with {viewingShare.sender.username}.</p>
            <div>
              <button className="journal-secondary" onClick={() => setConfirmSharedDelete(false)}>
                Cancel
              </button>
              <button className="journal-danger" onClick={() => void deleteReceivedShare()}>
                Delete from my archive
              </button>
            </div>
          </div>
        </div>
      )}
      {shareDialogOpen && viewing && (
        <div className="journal-confirm journal-share-dialog">
          <form onSubmit={submitShare}>
            <h3>Share this journal entry</h3>
            <p>
              This will give {meta.shareTarget ?? 'the other account'} read-only access to the original entry.
              You can revoke access later.
            </p>
            <label>
              A short message for the recipient
              <textarea
                value={shareNote}
                onChange={(event) => setShareNote(event.target.value)}
                maxLength={500}
                placeholder="Add a little context about why you are sharing this…"
              />
            </label>
            <span className="journal-share-counter">{shareNote.length} / 500</span>
            <div className="journal-share-dialog__actions">
              <button type="button" className="journal-secondary" onClick={() => setShareDialogOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="journal-primary" disabled={sharing || !meta.shareTarget}>
                <Share2 size={16} /> {sharing ? 'Sharing…' : 'Share entry'}
              </button>
            </div>
          </form>
        </div>
      )}
      {notificationPreview && (
        <div className="journal-confirm journal-notification">
          <div>
            <p className="journal-eyebrow">NEW SHARED ENTRY</p>
            <h3>{notificationPreview.sender.username} shared a journal entry</h3>
            <strong>{notificationPreview.entry.title}</strong>
            {notificationPreview.senderNote && <p>{notificationPreview.senderNote}</p>}
            <div className="journal-share-dialog__actions">
              <button
                className="journal-secondary"
                onClick={() => {
                  notificationDismissed.current = true;
                  setNotificationPreview(null);
                }}
              >
                Later
              </button>
              <button
                className="journal-primary"
                onClick={() => {
                  notificationDismissed.current = true;
                  void openSharedShare(notificationPreview);
                }}
              >
                Open shared entry
              </button>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
