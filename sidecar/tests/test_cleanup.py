from murmur.cleanup import fallback_cleanup


def test_removes_filler_words():
    out = fallback_cleanup("um so I was uh thinking you know about it")
    lowered = out.lower()
    assert "um" not in lowered.split()
    assert "uh" not in lowered.split()
    assert "you know" not in lowered
    assert "thinking" in lowered


def test_applies_self_correction():
    out = fallback_cleanup("let's meet Tuesday actually Wednesday")
    assert "Wednesday" in out
    assert "Tuesday" not in out


def test_capitalizes_and_punctuates():
    out = fallback_cleanup("hello there")
    assert out[0].isupper()
    assert out.endswith(".")


def test_capitalizes_standalone_i():
    out = fallback_cleanup("i think i can do it")
    assert " I " in f" {out} "
    assert "i think" not in out.lower() or "I think" in out


def test_applies_snippets():
    out = fallback_cleanup("please insert my sign off here", [("sign off", "Best, Alex")])
    assert "Best, Alex" in out


def test_empty_input_returns_empty():
    assert fallback_cleanup("   ") == ""


def test_never_answers_a_question():
    # The fallback must clean, not answer.
    out = fallback_cleanup("what is the capital of france")
    assert "paris" not in out.lower()
    assert "capital of france" in out.lower()
