import io
import json
import tempfile

from murmur.protocol import Sidecar


def run_requests(requests):
    """Drive the sidecar with a list of request dicts; return emitted messages."""
    sidecar = Sidecar(tempfile.mkdtemp())
    out = io.StringIO()
    import sys

    stdin = io.StringIO("".join(json.dumps(r) + "\n" for r in requests) + '{"type":"shutdown"}\n')
    old_in, old_out = sys.stdin, sys.stdout
    sys.stdin, sys.stdout = stdin, out
    try:
        sidecar.run()
    finally:
        sys.stdin, sys.stdout = old_in, old_out
    return [json.loads(line) for line in out.getvalue().splitlines() if line.strip()]


def responses_by_id(messages):
    return {m["id"]: m for m in messages if m.get("type") == "response"}


def test_ready_emitted_first():
    msgs = run_requests([])
    assert msgs[0]["type"] == "ready"


def test_settings_roundtrip_over_protocol():
    msgs = run_requests(
        [
            {"id": 1, "type": "get_settings"},
            {"id": 2, "type": "update_settings", "patch": {"styleDefault": "casual"}},
        ]
    )
    resp = responses_by_id(msgs)
    assert resp[1]["ok"] is True
    assert resp[1]["data"]["styleDefault"] == "auto"
    assert resp[2]["data"]["styleDefault"] == "casual"


def test_full_dictation_flow_with_mock_backend():
    msgs = run_requests(
        [
            {"id": 1, "type": "update_settings", "patch": {"sttBackend": "mock"}},
            {"id": 2, "type": "start_recording", "language": "auto"},
            {"id": 3, "type": "stop_recording", "style": "casual", "appName": "Slack", "persist": True},
            {"id": 4, "type": "get_history", "limit": 10},
            {"id": 5, "type": "get_stats"},
        ]
    )
    resp = responses_by_id(msgs)
    stop = resp[3]["data"]
    # Mock transcript contains fillers + a self-correction; cleanup must fix both.
    assert stop["rawTranscript"]
    assert stop["cleanedText"]
    assert "um" not in stop["cleanedText"].lower().split()
    assert "Wednesday" in stop["cleanedText"]
    assert "Tuesday" not in stop["cleanedText"]
    assert resp[4]["data"][0]["appName"] == "Slack"
    assert resp[5]["data"]["totalDictations"] == 1


def test_amplitude_events_emitted_during_recording():
    msgs = run_requests(
        [
            {"id": 1, "type": "start_recording"},
            {"id": 2, "type": "stop_recording", "transcribeOnly": True},
        ]
    )
    amps = [m for m in msgs if m.get("type") == "amplitude"]
    assert len(amps) >= 1
    assert all(0.0 <= m["level"] <= 1.0 for m in amps)


def test_unknown_request_returns_error():
    msgs = run_requests([{"id": 9, "type": "nope"}])
    resp = responses_by_id(msgs)
    assert resp[9]["ok"] is False
    assert "unknown request" in resp[9]["error"]
