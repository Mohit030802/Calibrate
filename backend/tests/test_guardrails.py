import hashlib
import hmac

import pytest

from app.core.security import redact_secrets, verify_webhook_signature
from app.services.diff_guard import check_code_loss
from app.services.github_mcp import GitHubMCPClient, GuardrailViolation, validate_tool_call

PREFIX = "calibrate/opt-"


def test_webhook_signature():
    body, secret = b'{"a":1}', "s3cret"
    sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    assert verify_webhook_signature(body, sig, secret)
    assert not verify_webhook_signature(body, "sha256=bad", secret)
    assert not verify_webhook_signature(body, None, secret)


@pytest.mark.parametrize("tool", ["merge_pull_request", "delete_branch", "delete_file", "unknown_tool"])
def test_denied_tools(tool):
    with pytest.raises(GuardrailViolation):
        validate_tool_call(tool, {}, PREFIX)


@pytest.mark.parametrize(
    "tool,args",
    [
        ("push_files", {"branch": "main"}),
        ("create_branch", {"branch": "feature/x"}),
        ("create_or_update_file", {}),
        ("create_pull_request", {"head": "someone:calibrate/opt-1"}),
    ],
)
def test_branch_prefix_enforced(tool, args):
    with pytest.raises(GuardrailViolation):
        validate_tool_call(tool, args, PREFIX)


def test_allowed_calls():
    validate_tool_call("get_file_contents", {"path": "a.py"}, PREFIX)
    validate_tool_call("push_files", {"branch": "calibrate/opt-123-fix-timeout"}, PREFIX)


async def test_client_blocks_before_network():
    class Boom:
        async def call_tool(self, *a, **k):
            raise AssertionError("transport must not be reached")

    client = GitHubMCPClient(transport=Boom())
    with pytest.raises(GuardrailViolation):
        await client.call_tool(1, "merge_pull_request", {})


def test_diff_guard():
    before = "\n".join(f"l{i}" for i in range(10))
    assert not check_code_loss(before, "\n".join(f"l{i}" for i in range(7))).ok
    assert check_code_loss(before, "\n".join(f"l{i}" for i in range(9))).ok


def test_redaction():
    assert "sk-" not in redact_secrets("key=sk-abcdefghijklmnopqrstuvwxyz123456")
