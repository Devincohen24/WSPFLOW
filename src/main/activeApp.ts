export interface AppContext {
  appName: string
  windowTitle: string
}

type ActiveWinFn = () => Promise<
  { title?: string; owner?: { name?: string } } | undefined
>

let activeWinFn: ActiveWinFn | null | undefined

function loadActiveWin(): ActiveWinFn | null {
  if (activeWinFn === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      activeWinFn = require('active-win') as ActiveWinFn
    } catch {
      activeWinFn = null
    }
  }
  return activeWinFn ?? null
}

/**
 * Detects the currently focused application (process name + window title).
 * Used both for the dictation history and for the style auto-detection that
 * shapes the cleanup prompt. Failures degrade to empty strings — insertion
 * still works, the text just gets the neutral style.
 */
export async function getActiveApp(): Promise<AppContext> {
  const fn = loadActiveWin()
  if (!fn) return { appName: '', windowTitle: '' }
  try {
    const info = await fn()
    return {
      appName: info?.owner?.name ?? '',
      windowTitle: info?.title ?? ''
    }
  } catch {
    return { appName: '', windowTitle: '' }
  }
}
