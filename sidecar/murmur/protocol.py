"""Newline-delimited JSON protocol over stdio.

Requests from the Electron main process carry an integer `id` and a `type`;
each gets a matching `{type: "response", id, ok, data|error}`. Unsolicited
events (amplitude, ready) are emitted as `{type: ...}` without an id.
"""
from __future__ import annotations

import json
import sys
import threading
from typing import Any

from .audio import Recorder
from .cleanup import Cleaner
from .db import Store
from .stt import Transcriber


class Sidecar:
    def __init__(self, data_dir: str):
        self.store = Store(data_dir)
        self.cleaner = Cleaner()
        self._recorder: Recorder | None = None
        self._write_lock = threading.Lock()
        self._running = True

    # -- output ------------------------------------------------------------

    def _send(self, obj: dict[str, Any]) -> None:
        line = json.dumps(obj, ensure_ascii=False)
        with self._write_lock:
            sys.stdout.write(line + "\n")
            sys.stdout.flush()

    def _emit(self, msg_type: str, **fields: Any) -> None:
        self._send({"type": msg_type, **fields})

    def _respond(self, req_id: Any, data: Any = None, ok: bool = True, error: str = "") -> None:
        payload: dict[str, Any] = {"type": "response", "id": req_id, "ok": ok}
        if ok:
            payload["data"] = data
        else:
            payload["error"] = error
        self._send(payload)

    # -- lifecycle ---------------------------------------------------------

    def run(self) -> None:
        self._emit("ready", version=1)
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                continue
            if msg.get("type") == "shutdown":
                break
            self._handle(msg)
        self._shutdown()

    def _shutdown(self) -> None:
        self._running = False
        if self._recorder is not None:
            try:
                self._recorder.cancel()
            except Exception:
                pass
        self.store.close()

    # -- dispatch ----------------------------------------------------------

    def _handle(self, msg: dict[str, Any]) -> None:
        req_id = msg.get("id")
        req_type = msg.get("type", "")
        handler = getattr(self, f"_op_{req_type}", None)
        if handler is None:
            self._respond(req_id, ok=False, error=f"unknown request: {req_type}")
            return
        try:
            data = handler(msg)
            self._respond(req_id, data=data)
        except Exception as exc:  # noqa: BLE001 - surface any handler error to main
            self._respond(req_id, ok=False, error=f"{type(exc).__name__}: {exc}")

    # -- settings / data ops ----------------------------------------------

    def _op_get_settings(self, _msg: dict[str, Any]) -> Any:
        return self.store.get_settings()

    def _op_update_settings(self, msg: dict[str, Any]) -> Any:
        return self.store.update_settings(msg.get("patch", {}))

    def _op_get_stats(self, _msg: dict[str, Any]) -> Any:
        return self.store.get_stats()

    def _op_get_history(self, msg: dict[str, Any]) -> Any:
        return self.store.get_history(int(msg.get("limit", 100)))

    def _op_clear_history(self, _msg: dict[str, Any]) -> Any:
        self.store.clear_history()
        return {"ok": True}

    def _op_get_dictionary(self, _msg: dict[str, Any]) -> Any:
        return self.store.get_dictionary()

    def _op_add_dictionary_term(self, msg: dict[str, Any]) -> Any:
        return self.store.add_dictionary_term(msg.get("term", ""), msg.get("note", ""))

    def _op_remove_dictionary_term(self, msg: dict[str, Any]) -> Any:
        return self.store.remove_dictionary_term(int(msg["id"]))

    def _op_get_snippets(self, _msg: dict[str, Any]) -> Any:
        return self.store.get_snippets()

    def _op_add_snippet(self, msg: dict[str, Any]) -> Any:
        return self.store.add_snippet(msg.get("trigger", ""), msg.get("expansion", ""))

    def _op_remove_snippet(self, msg: dict[str, Any]) -> Any:
        return self.store.remove_snippet(int(msg["id"]))

    # -- recording ---------------------------------------------------------

    def _op_start_recording(self, msg: dict[str, Any]) -> Any:
        if self._recorder is not None:
            self._recorder.cancel()
        self._pending_language = msg.get("language", "auto")
        self._recorder = Recorder(lambda level: self._emit("amplitude", level=level))
        self._recorder.start()
        return {"backend": self._recorder.backend}

    def _op_cancel_recording(self, _msg: dict[str, Any]) -> Any:
        if self._recorder is not None:
            self._recorder.cancel()
            self._recorder = None
        return {"ok": True}

    def _op_stop_recording(self, msg: dict[str, Any]) -> Any:
        if self._recorder is None:
            return {"rawTranscript": "", "cleanedText": "", "durationMs": 0, "language": ""}
        audio, duration_ms = self._recorder.stop()
        self._recorder = None

        settings = self.store.get_settings()
        language = getattr(self, "_pending_language", "auto")
        transcriber = Transcriber(backend=settings["sttBackend"], language=language)
        raw, detected = transcriber.transcribe(audio, language)

        if msg.get("transcribeOnly"):
            return {"rawTranscript": raw, "durationMs": duration_ms, "language": detected}

        cleaned = self.cleaner.cleanup(
            raw,
            style=msg.get("style", "neutral"),
            app_name=msg.get("appName", ""),
            dictionary_terms=self.store.dictionary_terms(),
            snippets=self.store.snippet_pairs(),
        )

        result = {
            "rawTranscript": raw,
            "cleanedText": cleaned,
            "durationMs": duration_ms,
            "language": detected,
        }
        if msg.get("persist") and cleaned:
            record = self.store.add_dictation(
                raw_transcript=raw,
                cleaned_text=cleaned,
                app_name=msg.get("appName", ""),
                duration_ms=duration_ms,
                language=detected,
            )
            result["id"] = record["id"]
        return result

    # -- command mode ------------------------------------------------------

    def _op_command(self, msg: dict[str, Any]) -> Any:
        text = self.cleaner.command(msg.get("instruction", ""), msg.get("selection", ""))
        return {"text": text}
