import { BrowserWindow, screen, shell } from 'electron'
import path from 'path'

const OVERLAY_WIDTH = 340
const OVERLAY_HEIGHT = 88
const OVERLAY_MARGIN_BOTTOM = 32

function pageUrl(win: BrowserWindow, page: 'index.html' | 'overlay.html'): void {
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}`)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer', page))
  }
}

/**
 * The recording pill: frameless, transparent, always-on-top, click-through
 * and never focusable — stealing focus from the target app would break
 * insertion, which is the most common failure mode for this kind of tool.
 */
export function createOverlayWindow(preloadPath: string): BrowserWindow {
  const overlay = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlay.setIgnoreMouseEvents(true)
  pageUrl(overlay, 'overlay.html')
  return overlay
}

export function positionOverlay(overlay: BrowserWindow): void {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const wa = display.workArea
  overlay.setBounds({
    x: Math.round(wa.x + (wa.width - OVERLAY_WIDTH) / 2),
    y: Math.round(wa.y + wa.height - OVERLAY_HEIGHT - OVERLAY_MARGIN_BOTTOM),
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT
  })
}

export function showOverlay(overlay: BrowserWindow): void {
  positionOverlay(overlay)
  overlay.showInactive()
}

/** The dashboard: stats, history, dictionary, snippets, settings. */
export function createDashboardWindow(preloadPath: string): BrowserWindow {
  const dashboard = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 760,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0e14',
    title: 'Murmur',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  dashboard.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  pageUrl(dashboard, 'index.html')
  return dashboard
}
