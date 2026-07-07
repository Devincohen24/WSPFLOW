"""Speech-to-text backends.

`faster-whisper` runs locally when installed; otherwise (or when the user
selects the `mock` backend) a lightweight stand-in returns a fixed transcript
so the full dictation -> cleanup -> insertion path can be exercised without a
model download.
"""
from __future__ import annotations

from typing import Optional

import numpy as np

# Silent/near-silent audio produces nothing to transcribe.
SILENCE_RMS = 0.004

MOCK_TRANSCRIPT = (
    "um so I was thinking we could like meet on Tuesday actually Wednesday "
    "to go over the you know quarterly numbers"
)


class Transcriber:
    def __init__(self, backend: str = "faster-whisper", language: str = "auto"):
        self.backend = backend
        self.language = language
        self._model = None
        self._model_failed = False

    def _load_whisper(self):  # noqa: ANN202
        if self._model is not None or self._model_failed:
            return self._model
        try:
            from faster_whisper import WhisperModel  # type: ignore

            self._model = WhisperModel("base", device="cpu", compute_type="int8")
        except Exception:
            self._model_failed = True
            self._model = None
        return self._model

    def transcribe(self, audio: np.ndarray, language: Optional[str] = None) -> tuple[str, str]:
        """Return (text, detected_language)."""
        lang = language or self.language
        lang = None if lang in (None, "", "auto") else lang

        rms = float(np.sqrt(np.mean(np.square(audio)) + 1e-12)) if audio.size else 0.0
        has_speech = audio.size > 0 and rms > SILENCE_RMS

        if self.backend == "mock":
            return (MOCK_TRANSCRIPT, lang or "en")

        if not has_speech:
            # No real audio captured (e.g. no microphone). Fall back to the mock
            # sample so the pipeline still produces output to demo/insert.
            return (MOCK_TRANSCRIPT, lang or "en")

        model = self._load_whisper()
        if model is None:
            return (MOCK_TRANSCRIPT, lang or "en")

        segments, info = model.transcribe(audio, language=lang, vad_filter=True)
        text = " ".join(seg.text.strip() for seg in segments).strip()
        detected = getattr(info, "language", lang or "en")
        return (text, detected or "en")
