// Shared contract between main, preload, and renderer. Keep this the single
// source of truth for channel names and payload shapes.

export type OverlayState = 'idle' | 'listening' | 'processing' | 'error' | 'inserted'

export type Style = 'auto' | 'casual' | 'professional' | 'technical' | 'neutral'
export type SttBackend = 'faster-whisper' | 'mock'

export interface Settings {
  dictationHotkey: string
  commandHotkey: string
  styleDefault: Style
  language: string
  launchAtLogin: boolean
  sttBackend: SttBackend
  insertionMethod: 'paste' | 'type'
  enabled: boolean
  maxRecordingSec: number
}

export interface DictationRecord {
  id: number
  timestamp: number
  rawTranscript: string
  cleanedText: string
  appName: string
  durationMs: number
  wordCount: number
  language: string
}

export interface DictionaryTerm {
  id: number
  term: string
  note: string
  createdAt: number
}

export interface Snippet {
  id: number
  triggerPhrase: string
  expansion: string
  createdAt: number
}

export interface Stats {
  totalDictations: number
  totalWords: number
  totalDurationMs: number
  avgWpm: number
  /** Minutes saved vs. typing at ~45 WPM. */
  timeSavedMin: number
}

// Renderer -> main (invoke/handle)
export interface Api {
  getSettings(): Promise<Settings>
  updateSettings(patch: Partial<Settings>): Promise<Settings>

  getStats(): Promise<Stats>
  getHistory(limit: number): Promise<DictationRecord[]>
  clearHistory(): Promise<void>

  getDictionary(): Promise<DictionaryTerm[]>
  addDictionaryTerm(term: string, note: string): Promise<DictionaryTerm[]>
  removeDictionaryTerm(id: number): Promise<DictionaryTerm[]>

  getSnippets(): Promise<Snippet[]>
  addSnippet(trigger: string, expansion: string): Promise<Snippet[]>
  removeSnippet(id: number): Promise<Snippet[]>

  setEnabled(enabled: boolean): Promise<Settings>

  onOverlayState(cb: (state: OverlayState, detail?: string) => void): () => void
  onAmplitude(cb: (level: number) => void): () => void
  onHistoryChanged(cb: () => void): () => void
}

export const IPC = {
  getSettings: 'settings:get',
  updateSettings: 'settings:update',
  getStats: 'stats:get',
  getHistory: 'history:get',
  clearHistory: 'history:clear',
  getDictionary: 'dictionary:get',
  addDictionaryTerm: 'dictionary:add',
  removeDictionaryTerm: 'dictionary:remove',
  getSnippets: 'snippets:get',
  addSnippet: 'snippets:add',
  removeSnippet: 'snippets:remove',
  setEnabled: 'app:setEnabled',
  // main -> renderer (events)
  overlayState: 'evt:overlayState',
  amplitude: 'evt:amplitude',
  historyChanged: 'evt:historyChanged'
} as const

export const DEFAULT_SETTINGS: Settings = {
  dictationHotkey: 'Ctrl+Meta',
  commandHotkey: 'Ctrl+Alt',
  styleDefault: 'auto',
  language: 'auto',
  launchAtLogin: false,
  sttBackend: 'faster-whisper',
  insertionMethod: 'paste',
  enabled: true,
  maxRecordingSec: 360
}
