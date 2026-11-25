"""Hermes network and shell helpers must fail closed."""

from backend.hermes.operations import run_shell_in_workspace, web_fetch_text
from backend.hermes.settings import HermesSettings


def make_settings(**overrides):
    values = {
        "tools_enabled": True,
        "workspace_root": "/tmp",
        "web_fetch_enabled": True,
        "web_allowlist": [],
        "web_max_bytes": 4096,
        "figma_token": None,
        "shell_enabled": True,
        "shell_timeout_sec": 5,
        "shell_allowed_commands": [],
    }
    values.update(overrides)
    return HermesSettings(**values)


def test_hermes_web_fetch_rejects_loopback_before_network(monkeypatch):
    def unexpected_request(*_args, **_kwargs):
        raise AssertionError("network request should not be attempted")

    monkeypatch.setattr("backend.hermes.operations.requests.get", unexpected_request)

    result = web_fetch_text("http://127.0.0.1/private", make_settings())

    assert result["ok"] is False
    assert "内网" in result["error"] or "本地" in result["error"]


def test_hermes_shell_requires_allowlist():
    result = run_shell_in_workspace("/tmp", "git status", make_settings())

    assert result["ok"] is False
    assert "ALLOWED_COMMANDS" in result["error"]


def test_hermes_shell_rejects_non_allowlisted_command():
    result = run_shell_in_workspace(
        "/tmp",
        "python -c 'print(1)'",
        make_settings(shell_allowed_commands=["git"]),
    )

    assert result["ok"] is False
    assert "白名单" in result["error"]
