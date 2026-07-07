from murmur.prompt import build_command_prompt, build_system_prompt


def test_system_prompt_includes_rule_five():
    p = build_system_prompt("neutral", "Mail", [], [])
    assert "NEVER summarize" in p
    assert "do NOT answer it" in p


def test_system_prompt_includes_dictionary_and_snippets():
    p = build_system_prompt(
        "technical", "VS Code", ["Claude API"], [("sign off", "Best, Alex")]
    )
    assert "Claude API" in p
    assert "sign off" in p
    assert "Best, Alex" in p
    assert "code tokens" in p  # technical style guidance


def test_command_prompt_carries_instruction_and_selection():
    p = build_command_prompt("make this formal", "hey whats up")
    assert "make this formal" in p
    assert "hey whats up" in p
    assert "INSTRUCTION" in p
    assert "SELECTION" in p
