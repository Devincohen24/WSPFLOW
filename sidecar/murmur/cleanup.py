"""LLM cleanup pass.

Primary path: the Anthropic Python SDK with a fast Haiku-class model — latency
matters more than depth here. Fallback path: a deterministic rule-based cleaner
so the app works end-to-end with no API key or network (and so the pipeline is
unit-testable).
"""
from __future__ import annotations

import os
import re
from typing import Iterable

from .prompt import build_command_prompt, build_system_prompt

# Haiku is the fast, low-latency tier. It still accepts `temperature`, so we can
# pin it to 0 for a faithful, deterministic cleanup (unlike the Opus 4.8 / Fable
# family, which reject sampling params).
CLEANUP_MODEL = os.environ.get("MURMUR_CLEANUP_MODEL", "claude-haiku-4-5")
CLEANUP_MAX_TOKENS = 1024

_FILLERS = [
    "um",
    "uh",
    "erm",
    "you know",
    "i mean",
    "sort of",
    "kind of",
    "like",  # only removed as a standalone discourse marker (see below)
]


def _strip_fillers(text: str) -> str:
    out = text
    for filler in _FILLERS:
        # Remove the filler when it stands alone as a word/phrase, keeping
        # surrounding spacing sane.
        out = re.sub(rf"(?<!\w){re.escape(filler)}(?!\w)", " ", out, flags=re.IGNORECASE)
    return re.sub(r"\s{2,}", " ", out).strip()


def _apply_self_corrections(text: str) -> str:
    # "X, actually Y" / "X — I mean Y" -> keep Y.
    text = re.sub(
        r"\b[\w'-]+(?:\s+[\w'-]+){0,3}[,;]?\s+actually\s+",
        "",
        text,
        flags=re.IGNORECASE,
    )
    return text


def _capitalize_sentences(text: str) -> str:
    text = text.strip()
    if not text:
        return text
    parts = re.split(r"([.!?]\s+)", text)
    rebuilt = []
    for part in parts:
        if part and part[0].isalpha():
            rebuilt.append(part[0].upper() + part[1:])
        else:
            rebuilt.append(part)
    result = "".join(rebuilt)
    result = re.sub(r"\bi\b", "I", result)
    if result and result[-1] not in ".!?":
        result += "."
    return result


def _apply_snippets(text: str, snippets: Iterable[tuple[str, str]]) -> str:
    for trigger, expansion in snippets:
        text = re.sub(re.escape(trigger), expansion, text, flags=re.IGNORECASE)
    return text


def fallback_cleanup(transcript: str, snippets: Iterable[tuple[str, str]] = ()) -> str:
    """Deterministic rule-based cleanup used when no LLM is available."""
    text = transcript.strip()
    if not text:
        return ""
    text = _apply_snippets(text, snippets)
    text = _apply_self_corrections(text)
    text = _strip_fillers(text)
    text = _capitalize_sentences(text)
    return text


def _strip_wrapping(text: str) -> str:
    text = text.strip()
    if len(text) >= 2 and text[0] in "\"'" and text[-1] == text[0]:
        text = text[1:-1].strip()
    return text


class Cleaner:
    """Runs the cleanup/command passes, using Claude when configured."""

    def __init__(self) -> None:
        self._client = None
        self._tried = False

    def _ensure_client(self):  # noqa: ANN202 - third-party type optional
        if self._tried:
            return self._client
        self._tried = True
        if not os.environ.get("ANTHROPIC_API_KEY"):
            return None
        try:
            import anthropic  # type: ignore

            self._client = anthropic.Anthropic()
        except Exception:
            self._client = None
        return self._client

    @property
    def uses_llm(self) -> bool:
        return self._ensure_client() is not None

    def cleanup(
        self,
        transcript: str,
        style: str,
        app_name: str,
        dictionary_terms: Iterable[str],
        snippets: Iterable[tuple[str, str]],
    ) -> str:
        transcript = transcript.strip()
        if not transcript:
            return ""
        client = self._ensure_client()
        if client is None:
            return fallback_cleanup(transcript, snippets)
        system = build_system_prompt(style, app_name, dictionary_terms, snippets)
        try:
            resp = client.messages.create(
                model=CLEANUP_MODEL,
                max_tokens=CLEANUP_MAX_TOKENS,
                temperature=0,
                system=system,
                messages=[{"role": "user", "content": transcript}],
            )
            text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
            return _strip_wrapping(text) or fallback_cleanup(transcript, snippets)
        except Exception:
            return fallback_cleanup(transcript, snippets)

    def command(self, instruction: str, selection: str) -> str:
        instruction = instruction.strip()
        selection = selection.strip()
        if not instruction or not selection:
            return selection
        client = self._ensure_client()
        if client is None:
            # No LLM: safest fallback is to leave the selection unchanged.
            return selection
        prompt = build_command_prompt(instruction, selection)
        try:
            resp = client.messages.create(
                model=CLEANUP_MODEL,
                max_tokens=CLEANUP_MAX_TOKENS,
                temperature=0,
                messages=[{"role": "user", "content": prompt}],
            )
            text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
            return _strip_wrapping(text) or selection
        except Exception:
            return selection
