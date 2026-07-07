import { Tray, Menu, nativeImage, BrowserWindow, app } from 'electron'
import { TRAY_ICON_DATA_URL } from './icon'

export interface TrayCallbacks {
  onToggleEnabled: (enabled: boolean) => void
  onOpenDashboard: () => void
  onQuit: () => void
  isEnabled: () => boolean
}

export function createTray(cbs: TrayCallbacks): Tray {
  const image = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
  if (process.platform === 'darwin') image.setTemplateImage(true)
  const tray = new Tray(image)
  tray.setToolTip('Murmur — voice dictation')

  const rebuild = (): void => {
    const menu = Menu.buildFromTemplate([
      {
        label: cbs.isEnabled() ? 'Dictation: On' : 'Dictation: Off',
        type: 'checkbox',
        checked: cbs.isEnabled(),
        click: (item) => cbs.onToggleEnabled(item.checked)
      },
      { type: 'separator' },
      { label: 'Open Dashboard', click: () => cbs.onOpenDashboard() },
      { label: 'Settings', click: () => cbs.onOpenDashboard() },
      { type: 'separator' },
      { label: 'Quit Murmur', click: () => cbs.onQuit() }
    ])
    tray.setContextMenu(menu)
  }

  rebuild()
  tray.on('click', () => cbs.onOpenDashboard())
  // Expose rebuild via a property so callers can refresh the checkbox state.
  ;(tray as Tray & { refresh: () => void }).refresh = rebuild
  return tray
}

export function focusDashboard(win: BrowserWindow | null): void {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  app.dock?.show?.()
}
