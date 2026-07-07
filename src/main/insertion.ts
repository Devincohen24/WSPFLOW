import { clipboard, NativeImage } from 'electron'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

const PASTE_SETTLE_MS = 150
const COPY_POLL_MS = 50
const COPY_TIMEOUT_MS = 600

interface ClipboardStash {
  text: string
  html: string
  rtf: string
  image: NativeImage
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function stashClipboard(): ClipboardStash {
  return {
    text: clipboard.readText(),
    html: clipboard.readHTML(),
    rtf: clipboard.readRTF(),
    image: clipboard.readImage()
  }
}

function restoreClipboard(stash: ClipboardStash): void {
  const data: Electron.Data = {}
  if (stash.text) data.text = stash.text
  if (stash.html) data.html = stash.html
  if (stash.rtf) data.rtf = stash.rtf
  if (!stash.image.isEmpty()) data.image = stash.image
  if (Object.keys(data).length > 0) clipboard.write(data)
  else clipboard.clear()
}

// ---------------------------------------------------------------------------
// Key simulation: prefer nut-js when the optional dependency is installed,
// otherwise fall back to per-platform shell tools (osascript / xdotool /
// PowerShell SendKeys).
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let nutModule: any | null | undefined
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadNut(): any | null {
  if (nutModule === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      nutModule = require('@nut-tree-fork/nut-js')
    } catch {
      nutModule = null
    }
  }
  return nutModule
}

async function sendChordViaNut(letter: string): Promise<boolean> {
  const nut = loadNut()
  if (!nut) return false
  try {
    const { keyboard, Key } = nut
    const mod = process.platform === 'darwin' ? Key.LeftCmd : Key.LeftControl
    const key = Key[letter.toUpperCase()]
    keyboard.config.autoDelayMs = 10
    await keyboard.pressKey(mod, key)
    await keyboard.releaseKey(mod, key)
    return true
  } catch {
    return false
  }
}

async function sendChordViaShell(letter: string): Promise<void> {
  if (process.platform === 'darwin') {
    await execAsync(
      `osascript -e 'tell application "System Events" to keystroke "${letter}" using command down'`
    )
  } else if (process.platform === 'win32') {
    await execAsync(
      `powershell -NoProfile -Command "$w = New-Object -ComObject wscript.shell; $w.SendKeys('^${letter}')"`
    )
  } else {
    // X11 first, then Wayland (wtype)
    try {
      await execAsync(`xdotool key --clearmodifiers ctrl+${letter}`)
    } catch {
      await execAsync(`wtype -M ctrl -k ${letter} -m ctrl`)
    }
  }
}

async function sendChord(letter: string): Promise<void> {
  if (await sendChordViaNut(letter)) return
  await sendChordViaShell(letter)
}

function escapeForSendKeys(text: string): string {
  return text.replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`)
}

function escapeForAppleScript(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export async function typeText(text: string): Promise<void> {
  const nut = loadNut()
  if (nut) {
    try {
      nut.keyboard.config.autoDelayMs = 5
      await nut.keyboard.type(text)
      return
    } catch {
      // fall through to shell
    }
  }
  if (process.platform === 'darwin') {
    await execAsync(
      `osascript -e 'tell application "System Events" to keystroke "${escapeForAppleScript(text)}"'`
    )
  } else if (process.platform === 'win32') {
    const escaped = escapeForSendKeys(text).replace(/'/g, "''")
    await execAsync(
      `powershell -NoProfile -Command "$w = New-Object -ComObject wscript.shell; $w.SendKeys('${escaped}')"`
    )
  } else {
    const b64 = Buffer.from(text, 'utf8').toString('base64')
    try {
      await execAsync(`bash -c 'xdotool type --delay 10 -- "$(echo ${b64} | base64 -d)"'`)
    } catch {
      await execAsync(`bash -c 'wtype -- "$(echo ${b64} | base64 -d)"'`)
    }
  }
}

export interface InsertOptions {
  method: 'paste' | 'type'
  /** Awaited before the paste chord is sent (e.g. wait for hotkey release). */
  beforeSend?: () => Promise<void>
}

/**
 * Inserts text at the cursor of the focused app.
 *
 * Paste method: stash clipboard -> write text -> send Ctrl/Cmd+V -> wait ->
 * restore the previous clipboard contents (text/html/rtf/image preserved).
 */
export async function insertText(text: string, opts: InsertOptions): Promise<void> {
  if (!text) return
  if (opts.beforeSend) await opts.beforeSend()

  if (opts.method === 'type') {
    await typeText(text)
    return
  }

  const stash = stashClipboard()
  try {
    clipboard.writeText(text)
    await delay(50) // let the clipboard settle before the paste chord
    await sendChord('v')
    await delay(PASTE_SETTLE_MS)
  } finally {
    restoreClipboard(stash)
  }
}

/**
 * Reads the current selection in the focused app by simulating a copy and
 * polling the clipboard. Restores the previous clipboard afterwards.
 * Returns null when nothing was selected / copyable.
 */
export async function copySelection(beforeSend?: () => Promise<void>): Promise<string | null> {
  if (beforeSend) await beforeSend()
  const stash = stashClipboard()
  const sentinel = `__murmur_${Date.now()}__`
  try {
    clipboard.writeText(sentinel)
    await sendChord('c')
    const started = Date.now()
    while (Date.now() - started < COPY_TIMEOUT_MS) {
      await delay(COPY_POLL_MS)
      const current = clipboard.readText()
      if (current && current !== sentinel) return current
    }
    return null
  } finally {
    restoreClipboard(stash)
  }
}
