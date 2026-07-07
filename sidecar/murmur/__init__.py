"""Murmur voice dictation sidecar.

Communicates with the Electron main process over newline-delimited JSON on
stdio. Owns microphone capture, speech-to-text, the Claude cleanup pass, and
the SQLite store (history, dictionary, snippets, settings).
"""

__version__ = "0.1.0"
