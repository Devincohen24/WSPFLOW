"""Speech-to-text backends.

`faster-whisper` runs locally when installed. The `mock` backend returns a
fixed transcript for demos and tests (and no-microphone CI). The real backend
never fabricates a transcript: if audio is silent it returns nothing, and if
the model can't load it raises a clear error rather than inserting a canned
sentence.
"""
from __future__ import annotations

import sys
from typing import Optional

import numpy as np

# Silent/near-silent audio produces nothing to transcribe.
SILENCE_RMS = 0.004

MOCK_TRANSCRIPT = (
    "um so I was thinking we could like meet on Tuesday actually Wednesday "
    "to go over the you know quarterly numbers"
)


def _log(msg: str) -> None:
    print(f"[stt] {msg}", file=sys.stderr, flush=True)


class WhisperUnavailable(RuntimeError):
    """Raised when the real STT backend is selected but can't run."""


class Transcriber:
    def __init__(self, backend: str = "faster-whisper", language: str = "auto"):
        self.backend = backend
        self.language = language
        self._model = None
        self._load_error = ""

    def _load_whisper(self):  # noqa: ANN202
        if self._model is not None:
            return self._model
        try:
            from faster_whisper import WhisperModel  # type: ignore

            _log("loading faster-whisper 'base' model (first run downloads it)...")
            self._model = WhisperModel("base", device="cpu", compute_type="int8")
            _log("faster-whisper model ready")
        except Exception as exc:  # noqa: BLE001
            self._load_error = str(exc)
            self._model = None
        return self._model

    def transcribe(self, audio: np.ndarray, language: Optional[str] = None) -> tuple[str, str]:
        """Return (text, detected_language)."""
        lang = language or self.language
        lang = None if lang in (None, "", "auto") else lang

        if self.backend == "mock":
            _log("mock backend selected; returning placeholder transcript")
            return (MOCK_TRANSCRIPT, lang or "en")

        rms = float(np.sqrt(np.mean(np.square(audio)) + 1e-12)) if audio.size else 0.0
        has_speech = audio.size > 0 and rms > SILENCE_RMS
        if not has_speech:
            _log(
                f"no speech captured (samples={audio.size}, rms={rms:.5f}); "
                "check microphone permission and that 'sounddevice' is installed"
            )
            return ("", lang or "en")

        model = self._load_whisper()
        if model is None:
            raise WhisperUnavailable(
                "faster-whisper is not available in this Python. Install it "
                "(pip install faster-whisper) in the interpreter Murmur spawns, "
                "or choose the 'mock' STT backend in Settings. "
                f"Import/load error: {self._load_error or 'unknown'}"
            )

        segments, info = model.transcribe(audio, language=lang, vad_filter=True)
        text = " ".join(seg.text.strip() for seg in segments).strip()
        detected = getattr(info, "language", lang or "en")
        _log(f"transcribed {audio.size} samples -> {len(text)} chars ({detected})")
        return (text, detected or "en")
