"""Microphone capture.

Uses sounddevice when available (16 kHz mono float32) and emits throttled
amplitude events for the overlay waveform. Degrades to a synthetic recorder
when no audio backend or device is present, so the UI still animates and the
rest of the pipeline stays exercisable.
"""
from __future__ import annotations

import sys
import threading
import time
from typing import Callable, Optional

import numpy as np

SAMPLE_RATE = 16000
AMPLITUDE_INTERVAL_S = 0.05


def _log(msg: str) -> None:
    print(f"[audio] {msg}", file=sys.stderr, flush=True)


class Recorder:
    def __init__(self, emit_amplitude: Callable[[float], None]):
        self._emit = emit_amplitude
        self._frames: list[np.ndarray] = []
        self._lock = threading.Lock()
        self._stream = None
        self._synthetic_thread: Optional[threading.Thread] = None
        self._running = False
        self._started_at = 0.0
        self._last_emit = 0.0
        self.backend = "none"

    def start(self) -> None:
        self._frames = []
        self._running = True
        self._started_at = time.time()
        self._last_emit = 0.0
        if not self._start_sounddevice():
            self._start_synthetic()

    def _start_sounddevice(self) -> bool:
        try:
            import sounddevice as sd  # type: ignore
        except Exception as exc:  # noqa: BLE001
            _log(f"'sounddevice' unavailable ({exc}); no real mic capture")
            return False
        try:

            def callback(indata, _frames, _time, _status):  # noqa: ANN001
                if not self._running:
                    return
                mono = indata[:, 0].copy() if indata.ndim > 1 else indata.copy()
                with self._lock:
                    self._frames.append(mono.astype(np.float32))
                self._maybe_emit(float(np.sqrt(np.mean(np.square(mono)) + 1e-9)))

            self._stream = sd.InputStream(
                samplerate=SAMPLE_RATE,
                channels=1,
                dtype="float32",
                callback=callback,
            )
            self._stream.start()
            self.backend = "sounddevice"
            _log("capturing from microphone via sounddevice")
            return True
        except Exception as exc:  # noqa: BLE001
            _log(f"could not open input stream ({exc}); is a microphone connected?")
            self._stream = None
            return False

    def _start_synthetic(self) -> None:
        self.backend = "synthetic"
        _log("using synthetic recorder (waveform animates but no audio is captured)")

        def run() -> None:
            phase = 0.0
            while self._running:
                phase += 0.35
                level = 0.08 + 0.06 * (1 + np.sin(phase)) + 0.03 * np.random.rand()
                self._emit(min(0.9, float(level)))
                time.sleep(AMPLITUDE_INTERVAL_S)

        self._synthetic_thread = threading.Thread(target=run, daemon=True)
        self._synthetic_thread.start()

    def _maybe_emit(self, rms: float) -> None:
        now = time.time()
        if now - self._last_emit < AMPLITUDE_INTERVAL_S:
            return
        self._last_emit = now
        # Normalize RMS to a lively 0..1 range for the waveform.
        level = min(1.0, max(0.03, rms * 8.0))
        self._emit(level)

    def stop(self) -> tuple[np.ndarray, int]:
        """Stop capture; return (audio_float32_mono, duration_ms)."""
        self._running = False
        duration_ms = int((time.time() - self._started_at) * 1000)
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            except Exception:
                pass
            self._stream = None
        if self._synthetic_thread is not None:
            self._synthetic_thread.join(timeout=0.5)
            self._synthetic_thread = None
        with self._lock:
            audio = (
                np.concatenate(self._frames)
                if self._frames
                else np.zeros(0, dtype=np.float32)
            )
            self._frames = []
        return audio, duration_ms

    def cancel(self) -> None:
        self.stop()
