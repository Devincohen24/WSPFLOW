import { app, BrowserWindow, ipcMain, Tray } from 'electron'
import path from 'path'
import { Sidecar } from './sidecar'
import { HotkeyManager } from './hotkeys'
import { createTray, focusDashboard } from './tray'
import { createOverlayWindow, createDashboardWindow, showOverlay } from './windows'
import { getActiveApp } from './activeApp'
import { detectStyle } from './styles'
import { insertText, copySelection } from './insertion'
import { IPC, DEFAULT_SETTINGS, type Settings, type OverlayState } from '../shared/ipc'

let sidecar: Sidecar
let hotkeys: HotkeyManager
let tray: Tray | null = null
let overlay: BrowserWindow | null = null
let dashboard: BrowserWindow | null = null
let settings: Settings = { ...DEFAULT_SETTINGS }
let recordingTimer: NodeJS.Timeout | null = null
let busy = false

const preloadPath = path.join(__dirname, '../preload/index.js')

// Single instance — a second launch just focuses the dashboard.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => openDashboard())
  app.whenReady().then(init)
}

function setOverlayState(state: OverlayState, detail?: string): void {
  overlay?.webContents.send(IPC.overlayState, state, detail)
  if (state === 'listening' || state === 'processing' || state === 'error') {
    if (overlay && !overlay.isVisible()) showOverlay(overlay)
  }
  if (state === 'idle' || state === 'inserted') {
    setTimeout(() => overlay?.hide(), state === 'inserted' ? 450 : 0)
  }
}

async function init(): Promise<void> {
  app.dock?.hide?.() // tray app: no dock icon until dashboard opens

  sidecar = new Sidecar()
  hotkeys = new HotkeyManager()
  overlay = createOverlayWindow(preloadPath)

  sidecar.on('amplitude', (msg: { level: number }) => {
    overlay?.webContents.send(IPC.amplitude, msg.level)
  })
  sidecar.on('ready', async () => {
    try {
      settings = (await sidecar.request<Settings>('get_settings')) ?? settings
    } catch {
      settings = { ...DEFAULT_SETTINGS }
    }
    applySettings()
  })
  sidecar.on('spawn-error', () => {
    setOverlayState('error', 'Voice engine failed to start')
  })

  sidecar.start()
  hotkeys.start()
  wireHotkeys()
  registerIpc()

  tray = createTray({
    isEnabled: () => settings.enabled,
    onToggleEnabled: (enabled) => setEnabled(enabled),
    onOpenDashboard: () => openDashboard(),
    onQuit: () => quit()
  })

  // Configure with defaults immediately so hotkeys work before the sidecar
  // hands back stored settings.
  applySettings()
}

function applySettings(): void {
  const res = hotkeys.configure(settings.dictationHotkey, settings.commandHotkey)
  if (!res.ok) {
    // Fall back to defaults if a stored hotkey is unparseable.
    hotkeys.configure(DEFAULT_SETTINGS.dictationHotkey, DEFAULT_SETTINGS.commandHotkey)
  }
  hotkeys.setEnabled(settings.enabled)
  ;(tray as (Tray & { refresh?: () => void }) | null)?.refresh?.()
  if (dashboard) dashboard.webContents.send(IPC.historyChanged)
}

function setEnabled(enabled: boolean): void {
  settings.enabled = enabled
  hotkeys.setEnabled(enabled)
  void sidecar.request('update_settings', { patch: { enabled } }).catch(() => undefined)
  ;(tray as (Tray & { refresh?: () => void }) | null)?.refresh?.()
}

function wireHotkeys(): void {
  hotkeys.on('dictation-start', () => void onDictationStart())
  hotkeys.on('dictation-stop', () => void onDictationStop())
  hotkeys.on('dictation-cancel', () => void onDictationCancel())
  hotkeys.on('hands-free', (on: boolean) => {
    if (on) setOverlayState('listening', 'hands-free')
  })
  hotkeys.on('command-start', () => void onCommandStart())
  hotkeys.on('command-stop', () => void onCommandStop())
}

// --- Dictation flow -------------------------------------------------------

async function onDictationStart(): Promise<void> {
  if (busy) return
  setOverlayState('listening')
  try {
    await sidecar.request('start_recording', { language: settings.language })
  } catch {
    setOverlayState('error', 'Could not start microphone')
    return
  }
  armRecordingLimit()
}

function armRecordingLimit(): void {
  clearRecordingLimit()
  recordingTimer = setTimeout(() => {
    setOverlayState('processing', 'Reached recording limit')
    hotkeys.forceIdle()
    void onDictationStop()
  }, settings.maxRecordingSec * 1000)
}

function clearRecordingLimit(): void {
  if (recordingTimer) {
    clearTimeout(recordingTimer)
    recordingTimer = null
  }
}

async function onDictationStop(): Promise<void> {
  clearRecordingLimit()
  if (busy) return
  busy = true
  setOverlayState('processing')
  try {
    const { appName, windowTitle } = await getActiveApp()
    const style = detectStyle(appName, windowTitle, settings.styleDefault)
    const result = await sidecar.request<{
      cleanedText: string
      rawTranscript: string
    }>(
      'stop_recording',
      { style, appName, persist: true },
      30000
    )
    const text = (result?.cleanedText ?? '').trim()
    if (!text) {
      setOverlayState('idle')
      return
    }
    await insertText(text, {
      method: settings.insertionMethod,
      beforeSend: () => hotkeys.waitForChordRelease()
    })
    setOverlayState('inserted')
    dashboard?.webContents.send(IPC.historyChanged)
  } catch (err) {
    setOverlayState('error', err instanceof Error ? err.message : 'Processing failed')
  } finally {
    busy = false
  }
}

async function onDictationCancel(): Promise<void> {
  clearRecordingLimit()
  try {
    await sidecar.request('cancel_recording')
  } catch {
    // ignore — nothing to cancel
  }
  setOverlayState('idle')
}

// --- Command mode ---------------------------------------------------------

async function onCommandStart(): Promise<void> {
  if (busy) return
  setOverlayState('listening', 'command')
  try {
    await sidecar.request('start_recording', { language: settings.language })
  } catch {
    setOverlayState('error', 'Could not start microphone')
  }
}

async function onCommandStop(): Promise<void> {
  if (busy) return
  busy = true
  setOverlayState('processing', 'command')
  try {
    const selection = await copySelection(() => hotkeys.waitForChordRelease())
    const { appName } = await getActiveApp()
    // Transcribe the spoken instruction.
    const stop = await sidecar.request<{ rawTranscript: string }>(
      'stop_recording',
      { persist: false, transcribeOnly: true },
      30000
    )
    const instruction = (stop?.rawTranscript ?? '').trim()
    if (!instruction || !selection) {
      setOverlayState('idle')
      return
    }
    const res = await sidecar.request<{ text: string }>(
      'command',
      { instruction, selection, appName },
      30000
    )
    const text = (res?.text ?? '').trim()
    if (!text) {
      setOverlayState('idle')
      return
    }
    await insertText(text, { method: settings.insertionMethod })
    setOverlayState('inserted')
  } catch (err) {
    setOverlayState('error', err instanceof Error ? err.message : 'Command failed')
  } finally {
    busy = false
  }
}

// --- Dashboard ------------------------------------------------------------

function openDashboard(): void {
  if (!dashboard) {
    dashboard = createDashboardWindow(preloadPath)
    dashboard.on('closed', () => {
      dashboard = null
      app.dock?.hide?.()
    })
    dashboard.once('ready-to-show', () => focusDashboard(dashboard))
  } else {
    focusDashboard(dashboard)
  }
}

// --- IPC ------------------------------------------------------------------

function proxy<T>(type: string, payload: Record<string, unknown> = {}): Promise<T> {
  return sidecar.request<T>(type, payload)
}

function registerIpc(): void {
  ipcMain.handle(IPC.getSettings, () => proxy('get_settings'))
  ipcMain.handle(IPC.updateSettings, async (_e, patch: Partial<Settings>) => {
    const next = await proxy<Settings>('update_settings', { patch })
    settings = next
    applySettings()
    return next
  })
  ipcMain.handle(IPC.getStats, () => proxy('get_stats'))
  ipcMain.handle(IPC.getHistory, (_e, limit: number) => proxy('get_history', { limit }))
  ipcMain.handle(IPC.clearHistory, () => proxy('clear_history'))
  ipcMain.handle(IPC.getDictionary, () => proxy('get_dictionary'))
  ipcMain.handle(IPC.addDictionaryTerm, (_e, term: string, note: string) =>
    proxy('add_dictionary_term', { term, note })
  )
  ipcMain.handle(IPC.removeDictionaryTerm, (_e, id: number) =>
    proxy('remove_dictionary_term', { id })
  )
  ipcMain.handle(IPC.getSnippets, () => proxy('get_snippets'))
  ipcMain.handle(IPC.addSnippet, (_e, trigger: string, expansion: string) =>
    proxy('add_snippet', { trigger, expansion })
  )
  ipcMain.handle(IPC.removeSnippet, (_e, id: number) => proxy('remove_snippet', { id }))
  ipcMain.handle(IPC.setEnabled, async (_e, enabled: boolean) => {
    setEnabled(enabled)
    return settings
  })
}

// --- Lifecycle ------------------------------------------------------------

function quit(): void {
  clearRecordingLimit()
  hotkeys?.stop()
  sidecar?.stop()
  tray?.destroy()
  app.quit()
}

app.on('window-all-closed', () => {
  // Tray app — keep running when the dashboard closes.
})

app.on('before-quit', () => {
  hotkeys?.stop()
  sidecar?.stop()
})
