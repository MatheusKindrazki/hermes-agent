"""A client's human reading of a machine-shaped prompt rides the durable user row as a display label.

The desktop submits an interactive-card action as a JSON envelope the model must receive verbatim and
sends ``display_text`` ("Montar pauta · Assunto: Aurora 731") beside it. The gateway keeps the envelope
as the row's ``content`` (what the model, compaction and search read) and persists the label in
``display_metadata["display_text"]``, so every transcript view (``session.resume``, the REST timeline,
a reload while the prompt is still queued) shows the label instead of the JSON.
"""

import json
from types import SimpleNamespace

from agent.message_metadata import PRE_LLM_BLOCK_WITHHELD_PROMPT, WITHHELD_PROMPT
from agent.turn_context import _stage_turn_user_message
from hermes_state import SessionDB
from hermes_state_common import QUEUED_PROMPT_METADATA_KEY
from run_agent import AIAgent
from tui_gateway import server

ACTION = json.dumps({"version": "1.0", "action": {
    "name": "confirmar", "surfaceId": "teste-largura", "context": {"Assunto": "Aurora 731", "Minutos": "37"}}})
LABEL = "Montar pauta · Assunto: Aurora 731 · Minutos: 37"


def _desktop_session(monkeypatch, db):
    monkeypatch.setattr(server, "_get_db", lambda: db)
    monkeypatch.setattr(server, "_schedule_agent_build", lambda _sid: None)
    monkeypatch.setattr(server, "_schedule_session_cap_enforcement", lambda: None)
    monkeypatch.setattr(server, "_register_session_cwd", lambda _session: None)
    resp = server.handle_request({"id": "c", "method": "session.create", "params": {"cols": 96, "source": "desktop"}})
    assert "result" in resp, resp
    return resp["result"]["session_id"], resp["result"]["stored_session_id"]


def _submit_inline(monkeypatch, session):
    """``prompt.submit`` with the agent build and the turn thread out of the way: what runs is the RPC's
    own normalisation and the submit-time row write."""
    class InlineThread:
        def __init__(self, target, **kwargs):
            self.target = target

        def start(self):
            self.target()

    monkeypatch.setattr(server.threading, "Thread", InlineThread)
    monkeypatch.setattr(server, "_start_agent_build", lambda *args: None)
    monkeypatch.setattr(server, "_restart_completed_failed_agent_build", lambda *args: False)
    monkeypatch.setattr(server, "_run_after_agent_ready", lambda *args: session.pop("_submit_user_row", None))


def _submit(sid, **params):
    return server.handle_request({"id": "p", "method": "prompt.submit", "params": {"session_id": sid, **params}})


def _user_rows(db, key):
    return [r for r in db.get_messages_as_conversation(key, include_row_ids=True) if r["role"] == "user"]


def _busy(session, in_flight="prompt A"):
    with session["history_lock"]:
        session["running"] = True
        server._start_inflight_turn(session, in_flight)


def _run_turn(session, db, key, text, reply):
    """The turn body ``_run_prompt_submit`` runs: adopt the staged row, crash-persist, flush the reply."""
    agent = SimpleNamespace(
        _session_db=db, _session_db_created=True, _persist_disabled=False, session_id=key,
        _session_persist_lock=None, _flushed_db_message_ids=set(), _flushed_db_message_session_id=None,
        _last_flushed_db_idx=0, _persist_user_message_idx=None, _persist_user_message_override=None,
        _persist_user_message_timestamp=None, _pending_cli_user_message=None)
    agent._ensure_db_session = lambda: None
    agent._flush_messages_to_session_db = AIAgent._flush_messages_to_session_db.__get__(agent, AIAgent)
    agent._flush_messages_to_session_db_unlocked = AIAgent._flush_messages_to_session_db_unlocked.__get__(agent, AIAgent)
    server._adopt_submit_user_row(session, agent, text, text)
    user_msg, _pending = _stage_turn_user_message(agent, text, text, None, None, None, None)
    messages = [user_msg]
    agent._persist_user_message_idx = 0
    agent._flush_messages_to_session_db(messages, [])
    agent._flush_messages_to_session_db(messages + [{"role": "assistant", "content": reply}], [])


def test_prompt_submit_persists_the_label_beside_the_model_facing_text(monkeypatch, tmp_path):
    db = SessionDB(db_path=tmp_path / "state.db")
    sid, key = _desktop_session(monkeypatch, db)
    session = server._sessions[sid]
    _submit_inline(monkeypatch, session)
    try:
        resp = _submit(sid, text=ACTION, display_text=f"  {LABEL}  ", title_preview="pasted")
        assert resp["result"]["status"] == "streaming", resp
        (row,) = _user_rows(db, key)
        # The model's row is the envelope; the label sits beside the title input, clobbering neither.
        assert row["content"] == ACTION
        assert row["display_metadata"] == {"title_preview": "pasted", "display_text": LABEL}
        # A reload while the turn still runs reads the label off the in-flight snapshot.
        assert server._inflight_snapshot(session)["display_metadata"]["display_text"] == LABEL
    finally:
        server._sessions.pop(sid, None)
        db.close()


def test_prompt_submit_normalises_the_label(monkeypatch, tmp_path):
    """A blank label is ignored, a long one is capped at 240 chars; the model text is never touched."""
    db = SessionDB(db_path=tmp_path / "state.db")
    sid, key = _desktop_session(monkeypatch, db)
    session = server._sessions[sid]
    _submit_inline(monkeypatch, session)
    try:
        for display_text in ("   ", "x" * 500):
            session["running"] = False
            assert _submit(sid, text=ACTION, display_text=display_text)["result"]["status"] == "streaming"
        blank, long = _user_rows(db, key)
        assert blank.get("display_metadata") is None
        assert long["display_metadata"] == {"display_text": "x" * 240}
        assert [blank["content"], long["content"]] == [ACTION, ACTION]
    finally:
        server._sessions.pop(sid, None)
        db.close()


def test_history_shows_the_label_and_keeps_the_metadata():
    rows = [
        {"role": "user", "content": ACTION, "display_metadata": {"display_text": LABEL}, "_row_id": 7, "timestamp": 1.0},
        {"role": "assistant", "content": "ok"},
    ]
    user, _assistant = server._history_to_messages(rows)
    assert user["text"] == LABEL
    # The metadata still ships, so a client can tell a label stands in for the content.
    assert user["display_metadata"] == {"display_text": LABEL}
    assert user["row_id"] == 7
    assert rows[0]["content"] == ACTION  # the projection never rewrites the stored row


def test_history_label_yields_to_a_withheld_prompt():
    """A pre_llm_call veto's withheld text is a security projection: it wins over a client label."""
    row = {"role": "user", "content": PRE_LLM_BLOCK_WITHHELD_PROMPT,
           "display_metadata": {WITHHELD_PROMPT: "what I typed", "display_text": LABEL}}
    (msg,) = server._history_to_messages([row])
    assert msg["text"] == "what I typed"


def test_busy_accept_keeps_the_label_on_the_queued_row_and_its_drained_replacement(monkeypatch, tmp_path):
    """A click while the agent is busy is durable at accept with its label, and the row the drain
    re-places at the transcript end keeps the label (minus the never-drained marker)."""
    db = SessionDB(db_path=tmp_path / "state.db")
    sid, key = _desktop_session(monkeypatch, db)
    session = server._sessions[sid]
    try:
        server._ensure_session_db_row(session)
        db.append_message(key, "user", content="prompt A")
        _busy(session)
        resp = server._handle_busy_submit("r1", sid, session, ACTION, "ws-1", queued=True, display_kind=None,
                                          display_metadata={"display_text": LABEL})
        assert resp["result"]["status"] == "queued"
        (accepted,) = [r for r in _user_rows(db, key) if r["content"] == ACTION]
        assert accepted["display_metadata"] == {"display_text": LABEL, QUEUED_PROMPT_METADATA_KEY: True}

        db.append_message(key, "assistant", content="reply A")
        with session["history_lock"]:
            session["running"] = False
            server._clear_inflight_turn(session)
        monkeypatch.setattr(server, "_run_prompt_submit",
                            lambda rid, s, sess, text, **kw: _run_turn(sess, db, key, text, "reply B"))
        assert server._drain_queued_prompt("r2", sid, session) is True
        (drained,) = [r for r in _user_rows(db, key) if r["content"] == ACTION]
        assert drained["_row_id"] != accepted["_row_id"]
        assert drained["display_metadata"] == {"display_text": LABEL}
    finally:
        server._sessions.pop(sid, None)
        db.close()


def test_a_labelled_prompt_never_merges_with_queued_text(monkeypatch, tmp_path):
    """A label describes one prompt: text typed while the labelled action waits stays its own
    envelope and row, instead of being glued onto the JSON under the action's label."""
    db = SessionDB(db_path=tmp_path / "state.db")
    sid, key = _desktop_session(monkeypatch, db)
    session = server._sessions[sid]
    try:
        _busy(session)
        server._handle_busy_submit("r1", sid, session, ACTION, "ws-1", queued=True, display_kind=None,
                                   display_metadata={"display_text": LABEL})
        server._handle_busy_submit("r2", sid, session, "and add the budget line", "ws-1", queued=True,
                                   display_kind=None)
        assert session["queued_prompt"]["text"] == ACTION
        assert [e["text"] for e in session["queued_prompts"]] == ["and add the budget line"]
        rows = _user_rows(db, key)
        assert [r["content"] for r in rows] == [ACTION, "and add the budget line"]
        assert rows[0]["display_metadata"]["display_text"] == LABEL
        assert "display_text" not in (rows[1].get("display_metadata") or {})
    finally:
        server._sessions.pop(sid, None)
        db.close()
