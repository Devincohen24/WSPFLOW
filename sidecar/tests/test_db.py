import os
import tempfile

from murmur.db import DEFAULT_SETTINGS, Store


def make_store():
    d = tempfile.mkdtemp()
    return Store(d)


def test_default_settings_roundtrip():
    s = make_store()
    settings = s.get_settings()
    assert settings["dictationHotkey"] == DEFAULT_SETTINGS["dictationHotkey"]
    assert settings["enabled"] is True


def test_update_settings_persists_and_ignores_unknown_keys():
    s = make_store()
    updated = s.update_settings({"enabled": False, "bogus": 1})
    assert updated["enabled"] is False
    assert "bogus" not in updated


def test_dictation_history_and_stats():
    s = make_store()
    s.add_dictation("um hello", "Hello.", "Slack", 4000, "en")
    s.add_dictation("raw two", "Two more words here.", "Mail", 6000, "en")
    hist = s.get_history(10)
    assert len(hist) == 2
    assert hist[0]["cleanedText"] == "Two more words here."
    stats = s.get_stats()
    assert stats["totalDictations"] == 2
    assert stats["totalWords"] == 5  # "Hello." -> 1, "Two more words here." -> 4
    assert stats["avgWpm"] > 0


def test_clear_history():
    s = make_store()
    s.add_dictation("a", "A word.", "", 1000, "en")
    s.clear_history()
    assert s.get_history() == []


def test_dictionary_crud():
    s = make_store()
    s.add_dictionary_term("Claude API", "product name")
    terms = s.dictionary_terms()
    assert "Claude API" in terms
    items = s.get_dictionary()
    s.remove_dictionary_term(items[0]["id"])
    assert s.dictionary_terms() == []


def test_snippet_crud():
    s = make_store()
    s.add_snippet("sign off", "Best, Alex")
    pairs = s.snippet_pairs()
    assert ("sign off", "Best, Alex") in pairs
    items = s.get_snippets()
    s.remove_snippet(items[0]["id"])
    assert s.snippet_pairs() == []
