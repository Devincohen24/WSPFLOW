import { EventEmitter } from 'events'
import { uIOhook, UiohookKey } from 'uiohook-napi'

/**
 * Global push-to-talk hotkeys via uiohook-napi (Electron's globalShortcut has
 * no keyup events, which push-to-talk needs).
 *
 * Dictation chord (default Ctrl+Meta):
 *   - hold  -> record while held, stop on release
 *   - tap   -> canceled (too short to be speech)
 *   - double-tap -> hands-free mode: keeps recording after release,
 *                   tap again to stop
 * Command chord (default Ctrl+Alt): hold, speak an instruction over the
 * current selection, release.
 */

const TAP_MAX_MS = 250
const DOUBLE_TAP_WINDOW_MS = 400

type ChordSpec = number[][] // one entry per token; each entry lists acceptable keycodes

function codesFor(token: string): number[] {
  const t = token.trim().toLowerCase()
  const keys = UiohookKey as unknown as Record<string, number>
  const pair = (a: string, b: string): number[] =>
    [keys[a], keys[b]].filter((c): c is number => typeof c === 'number')
  switch (t) {
    case 'ctrl':
    case 'control':
      return pair('Ctrl', 'CtrlRight')
    case 'shift':
      return pair('Shift', 'ShiftRight')
    case 'alt':
    case 'option':
      return pair('Alt', 'AltRight')
    case 'meta':
    case 'win':
    case 'super':
    case 'cmd':
    case 'command':
      return pair('Meta', 'MetaRight')
    case 'space':
      return typeof keys.Space === 'number' ? [keys.Space] : []
    default: {
      const name = t.length === 1 ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1)
      return typeof keys[name] === 'number' ? [keys[name]] : []
    }
  }
}

export function parseChord(hotkey: string): ChordSpec | null {
  const tokens = hotkey.split('+').filter((s) => s.trim().length > 0)
  if (tokens.length === 0) return null
  const spec = tokens.map(codesFor)
  return spec.every((codes) => codes.length > 0) ? spec : null
}

class ChordTracker {
  private active = false
  constructor(
    private spec: ChordSpec,
    private onDown: () => void,
    private onUp: () => void
  ) {}

  update(pressed: Set<number>): void {
    const down = this.spec.every((codes) => codes.some((c) => pressed.has(c)))
    if (down && !this.active) {
      this.active = true
      this.onDown()
    } else if (!down && this.active) {
      this.active = false
      this.onUp()
    }
  }

  anyKeyDown(pressed: Set<number>): boolean {
    return this.spec.some((codes) => codes.some((c) => pressed.has(c)))
  }
}

export class HotkeyManager extends EventEmitter {
  private pressed = new Set<number>()
  private dictation: ChordTracker | null = null
  private command: ChordTracker | null = null
  private started = false
  private enabled = true

  // dictation state machine
  private handsFree = false
  private recording = false
  private handsFreeArmed = false
  private suppressNextUp = false
  private chordDownAt = 0
  private lastTapEndAt = 0

  private commandActive = false

  start(): void {
    if (this.started) return
    this.started = true
    uIOhook.on('keydown', (e) => {
      this.pressed.add(e.keycode)
      this.updateChords()
    })
    uIOhook.on('keyup', (e) => {
      this.pressed.delete(e.keycode)
      this.updateChords()
    })
    uIOhook.start()
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    try {
      uIOhook.stop()
    } catch {
      // ignore
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled && this.recording) {
      this.recording = false
      this.handsFree = false
      this.emit('dictation-cancel')
    }
  }

  configure(dictationHotkey: string, commandHotkey: string): { ok: boolean; error?: string } {
    const d = parseChord(dictationHotkey)
    if (!d) return { ok: false, error: `Cannot parse hotkey: ${dictationHotkey}` }
    const c = parseChord(commandHotkey)
    if (!c) return { ok: false, error: `Cannot parse hotkey: ${commandHotkey}` }
    this.dictation = new ChordTracker(
      d,
      () => this.onDictationDown(),
      () => this.onDictationUp()
    )
    this.command = new ChordTracker(
      c,
      () => this.onCommandDown(),
      () => this.onCommandUp()
    )
    return { ok: true }
  }

  private updateChords(): void {
    if (!this.enabled) return
    this.dictation?.update(this.pressed)
    this.command?.update(this.pressed)
  }

  private onDictationDown(): void {
    if (this.commandActive) return
    const now = Date.now()
    if (this.handsFree) {
      // tap while hands-free -> stop and process
      this.handsFree = false
      this.recording = false
      this.suppressNextUp = true
      this.emit('dictation-stop')
      return
    }
    this.handsFreeArmed = now - this.lastTapEndAt < DOUBLE_TAP_WINDOW_MS
    this.chordDownAt = now
    this.recording = true
    this.emit('dictation-start', { handsFree: this.handsFreeArmed })
  }

  private onDictationUp(): void {
    if (this.suppressNextUp) {
      this.suppressNextUp = false
      return
    }
    if (!this.recording) return
    const heldMs = Date.now() - this.chordDownAt
    if (this.handsFreeArmed) {
      // second tap of a double-tap: keep recording after release
      this.handsFree = true
      this.emit('hands-free', true)
      return
    }
    if (heldMs < TAP_MAX_MS) {
      // a bare tap: too short to be speech; remember it for double-tap detection
      this.lastTapEndAt = Date.now()
      this.recording = false
      this.emit('dictation-cancel')
      return
    }
    this.recording = false
    this.emit('dictation-stop')
  }

  private onCommandDown(): void {
    if (this.recording || this.handsFree || this.commandActive) return
    this.commandActive = true
    this.emit('command-start')
  }

  private onCommandUp(): void {
    if (!this.commandActive) return
    this.commandActive = false
    this.emit('command-stop')
  }

  /** True while an external stop (e.g. auto-stop at the recording limit) should reset state. */
  forceIdle(): void {
    this.recording = false
    this.handsFree = false
    this.handsFreeArmed = false
    this.commandActive = false
  }

  /**
   * Resolves once every key of both chords is released — pasting while the
   * user still holds a modifier would send the wrong key combination.
   */
  waitForChordRelease(timeoutMs = 1500): Promise<void> {
    const stillDown = (): boolean =>
      Boolean(
        this.dictation?.anyKeyDown(this.pressed) || this.command?.anyKeyDown(this.pressed)
      )
    if (!stillDown()) return Promise.resolve()
    return new Promise((resolve) => {
      const started = Date.now()
      const poll = setInterval(() => {
        if (!stillDown() || Date.now() - started > timeoutMs) {
          clearInterval(poll)
          resolve()
        }
      }, 25)
    })
  }
}
