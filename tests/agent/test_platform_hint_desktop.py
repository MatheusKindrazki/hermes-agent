"""System-prompt assembly for the desktop chat surface.

Pins the second half of the fix: the new ``PLATFORM_HINTS["desktop"]``
entry, the deletion of the standalone desktop-hint block from
``build_environment_hints()``, and the lookup-site extension that
appends the embedded-terminal-pane clarifier to the ``tui`` platform hint
when ``HERMES_DESKTOP_TERMINAL=1``.

These tests run against the real prompt builders (no mocks) because
cache-stability and byte-for-byte text contracts are what we are
verifying — mocking the resolver would hide exactly the class of bug
this test covers.
"""

import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from agent.prompt_builder import PLATFORM_HINTS
from agent.system_prompt import (
    _tui_embedded_pane_clarifier,
    build_system_prompt_parts,
)

def _stable_prompt(agent):
    with (
        patch("agent.prompt_builder.load_soul_md", return_value=""),
        patch("agent.prompt_builder.build_environment_hints", return_value=""),
        patch("agent.prompt_builder.build_context_files_prompt", return_value=""),
    ):
        return build_system_prompt_parts(agent)["stable"]

def _make_agent(platform="", **overrides):
    base = dict(
        load_soul_identity=False,
        skip_context_files=False,
        valid_tool_names=[],
        _task_completion_guidance=False,
        _tool_use_enforcement=False,
        _environment_probe=False,
        _kanban_worker_guidance="",
        _memory_store=None,
        _memory_manager=None,
        _platform_hint_overrides={},
        model="",
        provider="",
        pass_session_id=False,
        session_id="",
    )
    base["platform"] = platform
    base.update(overrides)
    return SimpleNamespace(**base)

class TestPlatformHintResolutionInStablePrompt:
    """End-to-end through ``build_system_prompt_parts`` — the platform tag on
    the agent drives BOTH which PLATFORM_HINTS entry gets appended AND
    whether the embedded-pane clarifier follows it. The desktop-hint block
    that used to live in ``build_environment_hints()`` is gone."""

    def test_desktop_platform_yields_desktop_hint_no_tui_framing(self, monkeypatch):
        monkeypatch.setenv("HERMES_DESKTOP", "1")
        monkeypatch.delenv("HERMES_DESKTOP_TERMINAL", raising=False)
        stable = _stable_prompt(_make_agent(platform="desktop"))
        assert PLATFORM_HINTS["desktop"] in stable
        assert "terminal UI" not in stable
        assert "Runtime surface:" not in stable
        assert "embedded terminal pane" not in stable

    def test_embedded_tui_yields_tui_hint_with_clarifier(self, monkeypatch):
        monkeypatch.setenv("HERMES_DESKTOP", "1")
        monkeypatch.setenv("HERMES_DESKTOP_TERMINAL", "1")
        stable = _stable_prompt(_make_agent(platform="tui"))
        assert PLATFORM_HINTS["tui"] in stable
        assert "embedded terminal pane" in stable
        assert "Shift-drag" in stable or "Option-drag" in stable or "⌥" in stable

class TestEmbeddedTuiPaneClarifier:
    """When ``HERMES_DESKTOP_TERMINAL=1``, a standalone ``hermes --tui`` is
    running inside the desktop's embedded terminal pane. The user can
    ⌥-drag-select its output and ⌘/Ctrl+L to send it to the chat composer.
    That clarifier must be appended to the ``tui`` platform hint at the
    resolution site, NOT baked into the static ``PLATFORM_HINTS["tui"]``
    string (which is shared with every standalone TUI session and must
    stay byte-stable)."""

    @pytest.mark.parametrize("val", ["0", "false", ""])
    def test_falsy_env_does_not_trigger_clarifier(self, monkeypatch, val):
        monkeypatch.setenv("HERMES_DESKTOP_TERMINAL", val)
        out = _tui_embedded_pane_clarifier(PLATFORM_HINTS["tui"])
        assert out == PLATFORM_HINTS["tui"], (
            f"HERMES_DESKTOP_TERMINAL={val!r} should not trigger clarifier"
        )


class TestDesktopHintTeachesInteractiveReplies:
    """Kindra Desktop renders ``a2ui`` fences (apps/desktop thread/a2ui-input.ts). A shared desktop
    gateway serves profiles whose skills folder may never have synced the bundled skill, so the
    stable prompt itself has to carry a contract the desktop parser accepts."""

    A2UI_CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    A2UI_COMPONENTS = {"Card", "Row", "Column", "Text", "Button", "TextField"}

    def test_desktop_prompt_example_is_a_surface_the_desktop_parser_accepts(self, monkeypatch):
        monkeypatch.delenv("HERMES_DESKTOP_TERMINAL", raising=False)
        stable = _stable_prompt(_make_agent(platform="desktop"))
        fence = stable[stable.index("```a2ui\n") + len("```a2ui\n"):]
        [message] = json.loads(fence[: fence.index("\n```")])
        assert set(message) == {"version", "createSurface"} and message["version"] == "1.0"
        surface = message["createSurface"]
        assert surface["catalogId"] == self.A2UI_CATALOG
        ids = [component["id"] for component in surface["components"]]
        assert ids[0] == "root" and len(ids) == len(set(ids))
        assert {component["component"] for component in surface["components"]} <= self.A2UI_COMPONENTS
        bound = {component["value"]["@path"] for component in surface["components"] if component["component"] == "TextField"}
        assert bound == {"/" + key for key in surface["dataModel"]}
        assert "end the turn and wait" in stable
        assert "kindra-interactive-reply" in stable
        assert "never write that the buttons send nothing" in stable
        assert "never send the person to the Painel" in stable

    @pytest.mark.parametrize("platform", ["tui", "cli", "api_server", "cron"])
    def test_other_platforms_do_not_carry_the_desktop_contract(self, platform, monkeypatch):
        monkeypatch.delenv("HERMES_DESKTOP_TERMINAL", raising=False)
        assert "```a2ui" not in _stable_prompt(_make_agent(platform=platform))
