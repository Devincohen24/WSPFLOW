import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type Api, type OverlayState } from '../shared/ipc'

const api: Api = {
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),

  getStats: () => ipcRenderer.invoke(IPC.getStats),
  getHistory: (limit) => ipcRenderer.invoke(IPC.getHistory, limit),
  clearHistory: () => ipcRenderer.invoke(IPC.clearHistory),

  getDictionary: () => ipcRenderer.invoke(IPC.getDictionary),
  addDictionaryTerm: (term, note) => ipcRenderer.invoke(IPC.addDictionaryTerm, term, note),
  removeDictionaryTerm: (id) => ipcRenderer.invoke(IPC.removeDictionaryTerm, id),

  getSnippets: () => ipcRenderer.invoke(IPC.getSnippets),
  addSnippet: (trigger, expansion) => ipcRenderer.invoke(IPC.addSnippet, trigger, expansion),
  removeSnippet: (id) => ipcRenderer.invoke(IPC.removeSnippet, id),

  setEnabled: (enabled) => ipcRenderer.invoke(IPC.setEnabled, enabled),

  onOverlayState: (cb) => {
    const listener = (_: unknown, state: OverlayState, detail?: string): void => cb(state, detail)
    ipcRenderer.on(IPC.overlayState, listener)
    return () => ipcRenderer.removeListener(IPC.overlayState, listener)
  },
  onAmplitude: (cb) => {
    const listener = (_: unknown, level: number): void => cb(level)
    ipcRenderer.on(IPC.amplitude, listener)
    return () => ipcRenderer.removeListener(IPC.amplitude, listener)
  },
  onHistoryChanged: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.historyChanged, listener)
    return () => ipcRenderer.removeListener(IPC.historyChanged, listener)
  }
}

contextBridge.exposeInMainWorld('murmur', api)
