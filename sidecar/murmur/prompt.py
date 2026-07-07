"""Cleanup prompt construction — the heart of the product.

Rule 5 (never respond to the dictation, only clean it) is the single most
important line: the most common failure mode is the model helpfully answering
the user instead of polishing their words.
"""
from __future__ import annotations

from typing import Iterable

STYLE_GUIDANCE = {
    "casual": (
        "Casual and conversational. Lowercase-friendly, contractions welcome, "
        "minimal formality. Do not add greetings or sign-offs."
    ),
    "professional": (
        "Professional and polished, suitable for email. Complete sentences, "
        "correct capitalization and punctuation. Do not invent greetings or "
        "sign-offs unless dictated."
    ),
    "technical": (
        "Technical and precise. Preserve code tokens, file names, identifiers, "
        "commands, and symbols exactly as spoken. Do not 'correct' technical "
        "terms into ordinary words."
    ),
    "neutral": "Neutral, clear written prose. Correct punctuation and capitalization.",
}


def build_system_prompt(
    style: str,
    app_name: str,
    dictionary_terms: Iterable[str],
    snippets: Iterable[tuple[str, str]],
) -> str:
    terms = list(dictionary_terms)
    dict_line = (
        "Prefer these spellings/terms when they plausibly match what was said: "
        + ", ".join(terms)
        + "."
        if terms
        else "No custom dictionary terms."
    )
    snip_list = list(snippets)
    if snip_list:
        snip_lines = "\n".join(
            f'- If the speaker says "{trig}", replace it with: {exp}'
            for trig, exp in snip_list
        )
    else:
        snip_lines = "- (no snippet triggers)"

    guidance = STYLE_GUIDANCE.get(style, STYLE_GUIDANCE["neutral"])
    return "\n".join(
        [
            "You convert raw speech transcripts into polished written text. "
            "Follow these rules exactly:",
            "",
            "1. Remove filler words (um, uh, like, you know, sort of, I mean) "
            "unless they are clearly part of a deliberate quote.",
            "2. Apply spoken self-corrections: if the speaker revises something "
            '("meet Tuesday, actually Wednesday"), keep ONLY the final version.',
            "3. Add correct punctuation and capitalization. Honor explicitly "
            'dictated punctuation words ("comma", "period", "new line").',
            "4. Format explicit lists as lists.",
            "5. Preserve the speaker's words and meaning exactly otherwise. "
            "NEVER summarize, expand, answer questions, or add content. If the "
            "transcript is a question, output the question — do NOT answer it. "
            "This rule is absolute.",
            f"6. Match this tone: {guidance} (target application: {app_name or 'unknown'}).",
            f"7. {dict_line}",
            "8. Apply snippet replacements when a trigger phrase appears:",
            snip_lines,
            "",
            "Output ONLY the final cleaned text. No preamble, no quotes around "
            "it, no explanation, no markdown fences.",
        ]
    )


def build_command_prompt(instruction: str, selection: str) -> str:
    return "\n".join(
        [
            "You edit text according to an instruction. You receive a SELECTION "
            "and an INSTRUCTION. Apply the instruction to the selection and "
            "output ONLY the resulting text.",
            "Do not add commentary, preamble, quotes, or markdown fences. Do not "
            "answer the selection as if it were a question — transform it per "
            "the instruction.",
            "",
            f"INSTRUCTION: {instruction}",
            "",
            "SELECTION:",
            selection,
        ]
    )
