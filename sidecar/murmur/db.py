"""SQLite store for settings, history, dictionary, and snippets."""
from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any

DEFAULT_SETTINGS: dict[str, Any] = {
    "dictationHotkey": "Ctrl+Meta",
    "commandHotkey": "Ctrl+Alt",
    "styleDefault": "auto",
    "language": "auto",
    "launchAtLogin": False,
    "sttBackend": "faster-whisper",
    "insertionMethod": "paste",
    "enabled": True,
    "maxRecordingSec": 360,
}

# Typing speed used to estimate time saved vs. typing.
BASELINE_WPM = 45


class Store:
    def __init__(self, data_dir: str | Path):
        data_dir = Path(data_dir)
        data_dir.mkdir(parents=True, exist_ok=True)
        self.path = data_dir / "murmur.db"
        self.conn = sqlite3.connect(str(self.path))
        self.conn.row_factory = sqlite3.Row
        self._migrate()

    def _migrate(self) -> None:
        c = self.conn
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS dictations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp INTEGER NOT NULL,
                raw_transcript TEXT NOT NULL,
                cleaned_text TEXT NOT NULL,
                app_name TEXT NOT NULL DEFAULT '',
                duration_ms INTEGER NOT NULL DEFAULT 0,
                word_count INTEGER NOT NULL DEFAULT 0,
                language TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS dictionary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                term TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS snippets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                trigger_phrase TEXT NOT NULL,
                expansion TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )
        c.commit()

    # -- settings ----------------------------------------------------------

    def get_settings(self) -> dict[str, Any]:
        rows = self.conn.execute("SELECT key, value FROM settings").fetchall()
        stored = {r["key"]: json.loads(r["value"]) for r in rows}
        merged = dict(DEFAULT_SETTINGS)
        merged.update({k: v for k, v in stored.items() if k in DEFAULT_SETTINGS})
        return merged

    def update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        for key, value in patch.items():
            if key not in DEFAULT_SETTINGS:
                continue
            self.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, json.dumps(value)),
            )
        self.conn.commit()
        return self.get_settings()

    # -- dictations --------------------------------------------------------

    def add_dictation(
        self,
        raw_transcript: str,
        cleaned_text: str,
        app_name: str,
        duration_ms: int,
        language: str,
    ) -> dict[str, Any]:
        word_count = len(cleaned_text.split())
        ts = int(time.time() * 1000)
        cur = self.conn.execute(
            "INSERT INTO dictations"
            "(timestamp, raw_transcript, cleaned_text, app_name, duration_ms, word_count, language)"
            " VALUES(?,?,?,?,?,?,?)",
            (ts, raw_transcript, cleaned_text, app_name, duration_ms, word_count, language),
        )
        self.conn.commit()
        return self._dictation_row(int(cur.lastrowid))

    def _dictation_row(self, row_id: int) -> dict[str, Any]:
        r = self.conn.execute("SELECT * FROM dictations WHERE id = ?", (row_id,)).fetchone()
        return self._dictation_to_dict(r)

    @staticmethod
    def _dictation_to_dict(r: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": r["id"],
            "timestamp": r["timestamp"],
            "rawTranscript": r["raw_transcript"],
            "cleanedText": r["cleaned_text"],
            "appName": r["app_name"],
            "durationMs": r["duration_ms"],
            "wordCount": r["word_count"],
            "language": r["language"],
        }

    def get_history(self, limit: int = 100) -> list[dict[str, Any]]:
        rows = self.conn.execute(
            "SELECT * FROM dictations ORDER BY timestamp DESC LIMIT ?", (int(limit),)
        ).fetchall()
        return [self._dictation_to_dict(r) for r in rows]

    def clear_history(self) -> None:
        self.conn.execute("DELETE FROM dictations")
        self.conn.commit()

    def get_stats(self) -> dict[str, Any]:
        row = self.conn.execute(
            "SELECT COUNT(*) AS n, "
            "COALESCE(SUM(word_count),0) AS words, "
            "COALESCE(SUM(duration_ms),0) AS dur FROM dictations"
        ).fetchone()
        n = row["n"]
        words = row["words"]
        dur_ms = row["dur"]
        minutes = dur_ms / 60000 if dur_ms else 0
        avg_wpm = round(words / minutes) if minutes > 0 else 0
        time_saved_min = round(words / BASELINE_WPM - minutes) if words else 0
        return {
            "totalDictations": n,
            "totalWords": words,
            "totalDurationMs": dur_ms,
            "avgWpm": avg_wpm,
            "timeSavedMin": max(0, time_saved_min),
        }

    # -- dictionary --------------------------------------------------------

    def get_dictionary(self) -> list[dict[str, Any]]:
        rows = self.conn.execute("SELECT * FROM dictionary ORDER BY term COLLATE NOCASE").fetchall()
        return [
            {"id": r["id"], "term": r["term"], "note": r["note"], "createdAt": r["created_at"]}
            for r in rows
        ]

    def add_dictionary_term(self, term: str, note: str) -> list[dict[str, Any]]:
        self.conn.execute(
            "INSERT INTO dictionary(term, note, created_at) VALUES(?,?,?)",
            (term, note, int(time.time() * 1000)),
        )
        self.conn.commit()
        return self.get_dictionary()

    def remove_dictionary_term(self, term_id: int) -> list[dict[str, Any]]:
        self.conn.execute("DELETE FROM dictionary WHERE id = ?", (term_id,))
        self.conn.commit()
        return self.get_dictionary()

    def dictionary_terms(self) -> list[str]:
        return [r["term"] for r in self.conn.execute("SELECT term FROM dictionary").fetchall()]

    # -- snippets ----------------------------------------------------------

    def get_snippets(self) -> list[dict[str, Any]]:
        rows = self.conn.execute("SELECT * FROM snippets ORDER BY created_at DESC").fetchall()
        return [
            {
                "id": r["id"],
                "triggerPhrase": r["trigger_phrase"],
                "expansion": r["expansion"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ]

    def add_snippet(self, trigger: str, expansion: str) -> list[dict[str, Any]]:
        self.conn.execute(
            "INSERT INTO snippets(trigger_phrase, expansion, created_at) VALUES(?,?,?)",
            (trigger, expansion, int(time.time() * 1000)),
        )
        self.conn.commit()
        return self.get_snippets()

    def remove_snippet(self, snippet_id: int) -> list[dict[str, Any]]:
        self.conn.execute("DELETE FROM snippets WHERE id = ?", (snippet_id,))
        self.conn.commit()
        return self.get_snippets()

    def snippet_pairs(self) -> list[tuple[str, str]]:
        rows = self.conn.execute("SELECT trigger_phrase, expansion FROM snippets").fetchall()
        return [(r["trigger_phrase"], r["expansion"]) for r in rows]

    def close(self) -> None:
        self.conn.close()
