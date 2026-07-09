# Murmur

A system-wide AI voice dictation utility. Hold a global hotkey anywhere in the
OS, speak naturally, release, and clean, polished, formatted text is inserted at
your cursor — in Gmail, Slack, VS Code, a browser form, anything. It's an
invisible "voice keyboard," not a transcription window.

Unlike basic dictation, speech is **not transcribed verbatim**. It passes
through an LLM cleanup layer that removes filler words, fixes punctuation and
capitalization, applies spoken self-corrections ("meet Tuesday — actually
Wednesday" → "meet Wednesday"), formats lists, and adapts tone to the target app.

## How it works

1. Runs quietly in the system tray.
2. Hold the dictation hotkey (default `Ctrl+Win` / `Ctrl+Cmd`). A waveform pill
   appears near the bottom of the screen.
3. Speak — fillers, backtracking, and all.
4. Release. The pill shows a brief processing state.
5. Polished text is inserted at your cursor.

Double-tap the hotkey for hands-free long dictation. Hold the command hotkey
(default `Ctrl+Alt`) with text selected to speak an edit ("make this more
formal") and replace the selection.

## Quick start

```bash
npm install
npm run dev
```

Real backends for the Python sidecar (the app runs `python -m murmur`, so you
only need the libraries installed — the package itself does not need building):

```bash
pip install numpy sounddevice faster-whisper anthropic
export ANTHROPIC_API_KEY=...   # enables the Claude cleanup pass
```

Point the app at the interpreter that has these (especially with a venv):

```bash
# macOS/Linux
export MURMUR_PYTHON="$(which python)"
# Windows PowerShell
$env:MURMUR_PYTHON = "C:\path\to\.venv\Scripts\python.exe"
```

Or, equivalently, install via the sidecar's extras from the repo root:
`pip install -e "./sidecar[audio,whisper,llm]"` (run it from the repo root, not
your home folder, so the `./sidecar` path resolves).

Without a microphone or API key, Murmur falls back to mock STT and a rule-based
cleaner so the full flow still runs.

See [`PROJECT_STATE.md`](./PROJECT_STATE.md) for architecture and status.

## Tests

```bash
npm run typecheck     # TypeScript (main + renderer)
npm run test:sidecar  # pytest for the Python sidecar
npm run build         # electron-vite production build
```
