# Murmur — Project State

A Wispr Flow–style system-wide AI voice dictation app. Hold a global hotkey
anywhere, speak, release, and polished text is inserted at your cursor in
whatever app has focus. Speech is not transcribed verbatim — it passes through
an LLM cleanup layer (filler removal, punctuation, self-corrections, tone).

## Architecture

Electron shell + Python sidecar (the Attune pattern).

```
Electron main (Node/TS)          Python sidecar
 ├ uiohook-napi push-to-talk      ├ mic capture (sounddevice, 16k mono)
 ├ tray + overlay + dashboard     ├ STT (faster-whisper / mock)
 ├ active-win focus detection     ├ Claude cleanup (Haiku, temperature 0)
 ├ clipboard paste→restore        ├ SQLite: history/dictionary/snippets/settings
 └ nut-js / shell keystroke       └ stdio JSON protocol
        │  stdio (newline JSON)         │
        └───────────────────────────────┘
React + Tailwind renderer: overlay waveform pill + dashboard
```

## Build status — all phases 1–8 scaffolded and green

| Area | Status |
|------|--------|
| Electron skeleton, tray, dashboard, overlay | ✅ |
| uiohook push-to-talk (hold / tap / double-tap hands-free) | ✅ |
| Python sidecar mic capture + live amplitude events | ✅ |
| STT (faster-whisper local, mock fallback) | ✅ |
| Clipboard paste→restore + keystroke fallback + focus detection | ✅ |
| Claude cleanup pass (Haiku, system prompt, temp 0) + rule-based fallback | ✅ |
| Dictionary, snippets, app-aware styles, SQLite persistence | ✅ |
| Dashboard: stats/WPM, history, dictionary, snippets, settings | ✅ |
| Command mode (selection rewrite), recording limit, hands-free | ✅ |
| Packaging config (electron-builder) | ✅ |

**Verification:** `npm run typecheck` clean (main + renderer); `electron-vite build`
succeeds; `python3 -m pytest` → 21 passed; end-to-end sidecar subprocess smoke
test passes.

## Layout

```
src/
  main/       Electron main: sidecar bridge, hotkeys, insertion, windows, tray, styles
  preload/    contextBridge API (window.murmur)
  renderer/   React dashboard + transparent overlay pill (Tailwind)
  shared/     IPC channel + payload contract (single source of truth)
sidecar/
  murmur/     protocol, db, audio, stt, cleanup, prompt
  tests/      pytest: cleanup, db, prompt, protocol (21 tests)
```

## Running

```bash
npm install          # Electron binary download may need network
npm run dev          # launches app + spawns sidecar
npm run typecheck
npm run test:sidecar
npm run package      # electron-builder
```

The sidecar needs Python 3.10+. Install the runtime libraries into the
interpreter the app spawns (`python -m murmur` — the package itself does not
need installing):

```bash
pip install numpy sounddevice faster-whisper anthropic
# or from the repo root: pip install -e "./sidecar[audio,whisper,llm]"
```

Set `MURMUR_PYTHON` to that interpreter (e.g. a venv's python) so the spawned
process finds the deps. Set `ANTHROPIC_API_KEY` to enable the Claude cleanup
pass. Without the API key the app degrades to a rule-based cleaner; the `mock`
STT backend (Settings) returns a fixed placeholder for demos. The real STT
backend never fabricates a transcript — it stays silent on silence and errors
clearly if faster-whisper is missing.

## Cleanup model

`claude-haiku-4-5` — the fast, low-latency tier. It still accepts `temperature`,
so cleanup runs at `temperature=0` for faithful, deterministic polishing. Model
is overridable via `MURMUR_CLEANUP_MODEL`.

## Known follow-ups

- Streaming STT during recording to cut release-to-insert latency further.
- Screen-context capture (accessibility API) for spelling uncommon names.
- Learning loop: log post-insertion user edits to suggest dictionary terms.
- launch-at-login wiring is stored but not yet hooked to `app.setLoginItemSettings`.
- Insertion into elevated/admin windows on Windows needs matching privileges.
