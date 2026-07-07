import React, { useEffect, useState, useCallback } from 'react'
import type {
  Settings,
  Stats,
  DictationRecord,
  DictionaryTerm,
  Snippet,
  Style,
  SttBackend
} from '../../shared/ipc'

type Tab = 'overview' | 'history' | 'dictionary' | 'snippets' | 'settings'

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'history', label: 'History' },
  { id: 'dictionary', label: 'Dictionary' },
  { id: 'snippets', label: 'Snippets' },
  { id: 'settings', label: 'Settings' }
]

export function App(): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('overview')

  return (
    <div className="flex h-screen bg-ink-950 text-slate-100">
      <aside className="w-56 shrink-0 border-r border-ink-800 bg-ink-900 p-4 flex flex-col">
        <div className="flex items-center gap-2 px-2 py-3 mb-4">
          <span className="text-accent-500 text-2xl">◐</span>
          <span className="font-semibold text-lg tracking-tight">Murmur</span>
        </div>
        <nav className="flex flex-col gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                tab === t.id
                  ? 'bg-accent-600/20 text-accent-400'
                  : 'text-slate-400 hover:bg-ink-800 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto px-2 text-xs text-slate-600 leading-relaxed">
          Hold your hotkey anywhere, speak, release. Polished text lands at your cursor.
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto p-8">
          {tab === 'overview' && <Overview />}
          {tab === 'history' && <History />}
          {tab === 'dictionary' && <Dictionary />}
          {tab === 'snippets' && <Snippets />}
          {tab === 'settings' && <SettingsPanel />}
        </div>
      </main>
    </div>
  )
}

function Card({
  children,
  className = ''
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div className={`bg-ink-900 border border-ink-800 rounded-xl p-5 ${className}`}>{children}</div>
  )
}

function H1({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <h1 className="text-2xl font-semibold mb-6 tracking-tight">{children}</h1>
}

function fmtDuration(ms: number): string {
  const min = Math.floor(ms / 60000)
  const sec = Math.round((ms % 60000) / 1000)
  return min > 0 ? `${min}m ${sec}s` : `${sec}s`
}

// --- Overview -------------------------------------------------------------

function Overview(): React.JSX.Element {
  const [stats, setStats] = useState<Stats | null>(null)
  const [recent, setRecent] = useState<DictationRecord[]>([])

  const load = useCallback(async () => {
    setStats(await window.murmur.getStats())
    setRecent(await window.murmur.getHistory(5))
  }, [])

  useEffect(() => {
    load()
    return window.murmur.onHistoryChanged(load)
  }, [load])

  const tiles = [
    { label: 'Words dictated', value: stats ? stats.totalWords.toLocaleString() : '—' },
    { label: 'Dictations', value: stats ? stats.totalDictations.toLocaleString() : '—' },
    { label: 'Avg WPM', value: stats ? String(stats.avgWpm) : '—' },
    {
      label: 'Time saved vs typing',
      value: stats ? `${stats.timeSavedMin} min` : '—'
    }
  ]

  return (
    <>
      <H1>Overview</H1>
      <div className="grid grid-cols-2 gap-4 mb-6">
        {tiles.map((t) => (
          <Card key={t.label}>
            <div className="text-3xl font-semibold text-accent-400">{t.value}</div>
            <div className="text-sm text-slate-400 mt-1">{t.label}</div>
          </Card>
        ))}
      </div>
      <h2 className="text-sm font-medium text-slate-400 mb-3">Recent dictations</h2>
      <div className="flex flex-col gap-2">
        {recent.length === 0 && (
          <Card className="text-slate-500 text-sm">
            Nothing yet. Hold your dictation hotkey and speak to try it out.
          </Card>
        )}
        {recent.map((r) => (
          <Card key={r.id}>
            <div className="flex justify-between items-baseline mb-1">
              <span className="text-xs text-slate-500">
                {new Date(r.timestamp).toLocaleString()} · {r.appName || 'unknown app'}
              </span>
              <span className="text-xs text-slate-600">{r.wordCount} words</span>
            </div>
            <div className="text-sm text-slate-200">{r.cleanedText}</div>
          </Card>
        ))}
      </div>
    </>
  )
}

// --- History --------------------------------------------------------------

function History(): React.JSX.Element {
  const [items, setItems] = useState<DictationRecord[]>([])
  const load = useCallback(async () => setItems(await window.murmur.getHistory(200)), [])
  useEffect(() => {
    load()
    return window.murmur.onHistoryChanged(load)
  }, [load])

  return (
    <>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        <button
          onClick={async () => {
            await window.murmur.clearHistory()
            load()
          }}
          className="text-xs px-3 py-1.5 rounded-lg border border-ink-700 text-slate-400 hover:text-slate-200 hover:border-ink-600"
        >
          Clear all
        </button>
      </div>
      <div className="flex flex-col gap-2">
        {items.length === 0 && (
          <Card className="text-slate-500 text-sm">No dictation history yet.</Card>
        )}
        {items.map((r) => (
          <Card key={r.id}>
            <div className="flex justify-between items-baseline mb-2">
              <span className="text-xs text-slate-500">
                {new Date(r.timestamp).toLocaleString()} · {r.appName || 'unknown'} ·{' '}
                {fmtDuration(r.durationMs)}
              </span>
              <span className="text-xs text-slate-600">{r.wordCount} words</span>
            </div>
            <div className="text-sm text-slate-100 mb-2">{r.cleanedText}</div>
            {r.rawTranscript && r.rawTranscript !== r.cleanedText && (
              <details className="text-xs text-slate-500">
                <summary className="cursor-pointer hover:text-slate-300">Raw transcript</summary>
                <div className="mt-1 text-slate-400">{r.rawTranscript}</div>
              </details>
            )}
          </Card>
        ))}
      </div>
    </>
  )
}

// --- Dictionary -----------------------------------------------------------

function Dictionary(): React.JSX.Element {
  const [terms, setTerms] = useState<DictionaryTerm[]>([])
  const [term, setTerm] = useState('')
  const [note, setNote] = useState('')
  const load = useCallback(async () => setTerms(await window.murmur.getDictionary()), [])
  useEffect(() => {
    load()
  }, [load])

  const add = async (): Promise<void> => {
    if (!term.trim()) return
    setTerms(await window.murmur.addDictionaryTerm(term.trim(), note.trim()))
    setTerm('')
    setNote('')
  }

  return (
    <>
      <H1>Personal dictionary</H1>
      <p className="text-sm text-slate-400 mb-4">
        Names, jargon, and product terms Murmur should prefer when polishing your speech.
      </p>
      <Card className="mb-6">
        <div className="flex gap-2">
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder="Term (e.g. Claude API)"
            className="flex-1 bg-ink-950 border border-ink-700 rounded-lg px-3 py-2 text-sm outline-none focus:border-accent-600"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder="Note (optional)"
            className="flex-1 bg-ink-950 border border-ink-700 rounded-lg px-3 py-2 text-sm outline-none focus:border-accent-600"
          />
          <button
            onClick={add}
            className="px-4 py-2 rounded-lg bg-accent-600 text-white text-sm hover:bg-accent-500"
          >
            Add
          </button>
        </div>
      </Card>
      <div className="flex flex-col gap-2">
        {terms.map((t) => (
          <Card key={t.id} className="flex justify-between items-center">
            <div>
              <div className="text-sm text-slate-100">{t.term}</div>
              {t.note && <div className="text-xs text-slate-500">{t.note}</div>}
            </div>
            <button
              onClick={async () => setTerms(await window.murmur.removeDictionaryTerm(t.id))}
              className="text-slate-600 hover:text-red-400 text-sm"
            >
              Remove
            </button>
          </Card>
        ))}
      </div>
    </>
  )
}

// --- Snippets -------------------------------------------------------------

function Snippets(): React.JSX.Element {
  const [snips, setSnips] = useState<Snippet[]>([])
  const [trigger, setTrigger] = useState('')
  const [expansion, setExpansion] = useState('')
  const load = useCallback(async () => setSnips(await window.murmur.getSnippets()), [])
  useEffect(() => {
    load()
  }, [load])

  const add = async (): Promise<void> => {
    if (!trigger.trim() || !expansion.trim()) return
    setSnips(await window.murmur.addSnippet(trigger.trim(), expansion.trim()))
    setTrigger('')
    setExpansion('')
  }

  return (
    <>
      <H1>Voice snippets</H1>
      <p className="text-sm text-slate-400 mb-4">
        Say a trigger phrase and Murmur expands it — e.g. “insert my calendar link”.
      </p>
      <Card className="mb-6">
        <div className="flex flex-col gap-2">
          <input
            value={trigger}
            onChange={(e) => setTrigger(e.target.value)}
            placeholder="Trigger phrase (e.g. sign off)"
            className="bg-ink-950 border border-ink-700 rounded-lg px-3 py-2 text-sm outline-none focus:border-accent-600"
          />
          <textarea
            value={expansion}
            onChange={(e) => setExpansion(e.target.value)}
            placeholder="Expansion text"
            rows={2}
            className="bg-ink-950 border border-ink-700 rounded-lg px-3 py-2 text-sm outline-none focus:border-accent-600 resize-none"
          />
          <button
            onClick={add}
            className="self-end px-4 py-2 rounded-lg bg-accent-600 text-white text-sm hover:bg-accent-500"
          >
            Add snippet
          </button>
        </div>
      </Card>
      <div className="flex flex-col gap-2">
        {snips.map((s) => (
          <Card key={s.id} className="flex justify-between items-start">
            <div>
              <div className="text-sm text-accent-400">“{s.triggerPhrase}”</div>
              <div className="text-sm text-slate-300 mt-1">{s.expansion}</div>
            </div>
            <button
              onClick={async () => setSnips(await window.murmur.removeSnippet(s.id))}
              className="text-slate-600 hover:text-red-400 text-sm"
            >
              Remove
            </button>
          </Card>
        ))}
      </div>
    </>
  )
}

// --- Settings -------------------------------------------------------------

function Field({
  label,
  hint,
  children
}: {
  label: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between py-3 border-b border-ink-800 last:border-0">
      <div>
        <div className="text-sm text-slate-200">{label}</div>
        {hint && <div className="text-xs text-slate-500 mt-0.5">{hint}</div>}
      </div>
      <div>{children}</div>
    </div>
  )
}

const inputCls =
  'bg-ink-950 border border-ink-700 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-accent-600 min-w-[180px]'

function SettingsPanel(): React.JSX.Element {
  const [s, setS] = useState<Settings | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.murmur.getSettings().then(setS)
  }, [])

  const patch = async (p: Partial<Settings>): Promise<void> => {
    const next = await window.murmur.updateSettings(p)
    setS(next)
    setSaved(true)
    setTimeout(() => setSaved(false), 1200)
  }

  if (!s) return <div className="text-slate-500">Loading…</div>

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        {saved && <span className="text-xs text-green-400">Saved</span>}
      </div>

      <Card className="mb-4">
        <Field label="Dictation enabled" hint="Master switch for the global hotkey">
          <Toggle checked={s.enabled} onChange={(v) => patch({ enabled: v })} />
        </Field>
        <Field label="Dictation hotkey" hint="Hold to talk, double-tap for hands-free">
          <input
            className={inputCls}
            defaultValue={s.dictationHotkey}
            onBlur={(e) => patch({ dictationHotkey: e.target.value })}
          />
        </Field>
        <Field label="Command hotkey" hint="Hold, speak an edit for the selected text">
          <input
            className={inputCls}
            defaultValue={s.commandHotkey}
            onBlur={(e) => patch({ commandHotkey: e.target.value })}
          />
        </Field>
      </Card>

      <Card className="mb-4">
        <Field label="Style" hint="Tone the cleanup adapts to (auto detects the app)">
          <select
            className={inputCls}
            value={s.styleDefault}
            onChange={(e) => patch({ styleDefault: e.target.value as Style })}
          >
            {(['auto', 'casual', 'professional', 'technical', 'neutral'] as Style[]).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Language" hint="Spoken language, or auto-detect">
          <input
            className={inputCls}
            defaultValue={s.language}
            onBlur={(e) => patch({ language: e.target.value })}
          />
        </Field>
        <Field label="Insertion method" hint="Paste is fastest; type is a fallback">
          <select
            className={inputCls}
            value={s.insertionMethod}
            onChange={(e) => patch({ insertionMethod: e.target.value as 'paste' | 'type' })}
          >
            <option value="paste">paste</option>
            <option value="type">type</option>
          </select>
        </Field>
      </Card>

      <Card>
        <Field label="Speech-to-text backend" hint="Local faster-whisper or built-in mock">
          <select
            className={inputCls}
            value={s.sttBackend}
            onChange={(e) => patch({ sttBackend: e.target.value as SttBackend })}
          >
            <option value="faster-whisper">faster-whisper (local)</option>
            <option value="mock">mock</option>
          </select>
        </Field>
        <Field label="Max recording length" hint="Auto-stops at this limit">
          <input
            type="number"
            className={inputCls}
            defaultValue={s.maxRecordingSec}
            onBlur={(e) => patch({ maxRecordingSec: Number(e.target.value) || 360 })}
          />
        </Field>
        <Field label="Launch at login">
          <Toggle checked={s.launchAtLogin} onChange={(v) => patch({ launchAtLogin: v })} />
        </Field>
      </Card>
    </>
  )
}

function Toggle({
  checked,
  onChange
}: {
  checked: boolean
  onChange: (v: boolean) => void
}): React.JSX.Element {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors relative ${
        checked ? 'bg-accent-600' : 'bg-ink-700'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : ''
        }`}
      />
    </button>
  )
}
