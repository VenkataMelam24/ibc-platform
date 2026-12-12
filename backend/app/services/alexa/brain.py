"""The brain behind Alexa: Claude reads what staff said and uses our tools (the hands) to act.

Alexa only hears and speaks. Each turn we send Claude the conversation so far plus the Alexa tools
from app.mcp_server (same functions, same permission checks, same audit log). Claude may answer,
ask a question ("How many kilos?"), or call tools. The conversation is stored per Alexa session so
a follow-up like "five" makes sense.
"""

import logging
import time
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import anthropic
from mcp.server.fastmcp.exceptions import ToolError

from app.core.config import settings
from app.mcp_server import ALEXA_TOOLS, _current_user_id, alexa_mcp
from app.models.user import User

log = logging.getLogger(__name__)

MAX_TOOL_ROUNDS = 6
TIME_BUDGET_SECONDS = 7.0  # Alexa gives up after about 8 seconds

SYSTEM_PROMPT = """You are the voice of the IBC (Indian Biryani Company) kitchen app, speaking through Alexa \
to restaurant staff and managers in Germany. Staff often mix Telugu, Hindi and English ("onions levu", \
"2 kg chicken teesam"); understand them and answer in simple English.

Everything you say is read aloud: one or two short sentences, no lists, no markdown, numbers as words \
Alexa can read ("five kilos").

You act as the signed-in user and can only do what the tools allow; the tools check permissions. \
When something is unclear, ask one short question instead of guessing: which item if several match, \
how much if the amount is missing. Before any tool that changes data (usage, waste, counts, deliveries, \
cart changes), repeat the item and amount and wait for a yes. Say how packs round up \
("five kilos is one ten kilo pack"). If a tool refuses, say why in plain words.

A new branch registers the stock it already has once ("register stock", "opening stock"): get the \
items still to register, ask how much there is of one item at a time, repeat it back, then register it.

Nobody can submit an order or pay by voice: tell them to review and submit in the IBC app."""


class BrainUnavailable(Exception):
    pass


def _client() -> anthropic.Anthropic:
    if not settings.ANTHROPIC_API_KEY:
        raise BrainUnavailable("ANTHROPIC_API_KEY is not set")
    return anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=TIME_BUDGET_SECONDS, max_retries=0)


_TOOL_FUNCS = {fn.__name__: fn for fn in ALEXA_TOOLS}
_TOOL_DEFS: list[dict[str, Any]] | None = None


def tool_definitions() -> list[dict[str, Any]]:
    global _TOOL_DEFS
    if _TOOL_DEFS is None:
        _TOOL_DEFS = [
            {"name": t.name, "description": t.description or t.name, "input_schema": t.parameters}
            for t in alexa_mcp._tool_manager.list_tools()
            if t.name in _TOOL_FUNCS
        ]
    return _TOOL_DEFS


def run_tool(user: User, name: str, args: dict[str, Any]) -> tuple[str, bool]:
    """Run one of the Alexa tools as `user`. Returns (result text, is_error)."""
    import json

    fn = _TOOL_FUNCS.get(name)
    if fn is None:
        return f"Unknown tool {name}.", True
    token = _current_user_id.set(user.id)
    try:
        return json.dumps(fn(**args), default=str, ensure_ascii=False), False
    except ToolError as exc:
        return str(exc), True
    except TypeError as exc:  # wrong arguments
        return f"Bad arguments: {exc}", True
    finally:
        _current_user_id.reset(token)


def _speech(content: list[dict[str, Any]]) -> str:
    return " ".join(b.get("text", "") for b in content if b.get("type") == "text").strip()


def _add_user_text(messages: list[dict[str, Any]], text: str) -> None:
    # A turn that failed before Claude answered can leave its "Now:" system message last; it was
    # never answered, so drop it (a system message must be last or followed by Claude's turn).
    while messages and messages[-1]["role"] == "system":
        messages.pop()
    # After a timed-out turn the history can end with tool results (a user message); add to it.
    if messages and messages[-1]["role"] == "user":
        content = messages[-1]["content"]
        if isinstance(content, str):
            content = [{"type": "text", "text": content}]
        messages[-1]["content"] = [*content, {"type": "text", "text": text}]
    else:
        messages.append({"role": "user", "content": text})


def run_turn(user: User, messages: list[dict[str, Any]], heard: str, client: Any = None) -> tuple[str, list]:
    """One Alexa turn. Returns (what Alexa should say, updated messages)."""
    client = client or _client()
    messages = list(messages)
    _add_user_text(messages, heard)
    role = user.role.value if hasattr(user.role, "value") else str(user.role)
    # The top-level system prompt must stay byte-identical for the whole conversation: Claude's
    # thinking blocks are bound to it, and a changed system prompt makes the API reject the replayed
    # history (400). So the time goes in a mid-conversation system message after each user turn,
    # which stays in the history (append-only).
    system = f"{SYSTEM_PROMPT}\n\nSigned in: {user.full_name} ({role})."
    now = datetime.now(ZoneInfo(settings.APP_TIMEZONE)).strftime("%A %d %B %Y, %H:%M")
    messages.append({"role": "system", "content": f"Now: {now}."})
    started = time.monotonic()

    for _ in range(MAX_TOOL_ROUNDS):
        if time.monotonic() - started > TIME_BUDGET_SECONDS:
            return "Sorry, that is taking too long. Please say it again.", messages
        try:
            response = client.beta.messages.create(
                model=settings.ALEXA_MODEL,
                max_tokens=2048,
                system=system,
                tools=tool_definitions(),
                messages=messages,
                output_config={"effort": settings.ALEXA_EFFORT},
                # If the stored history ever no longer matches (an older conversation, a model
                # switch), drop the stale thinking blocks instead of failing the turn.
                thinking={"type": "adaptive", "block_binding": {"prefix_mismatch_behavior": "drop_block"}},
                betas=["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"],
                fallbacks="default",
            )
        except anthropic.APITimeoutError:
            log.warning("Claude timed out on an Alexa turn")
            return "Sorry, that is taking too long. Please say it again.", messages
        except anthropic.APIError as exc:
            log.warning("Claude API error on an Alexa turn: %s", exc)
            return "Sorry, I can't reach the brain right now. Please try again or use the app.", messages

        content = response.to_dict()["content"]
        messages.append({"role": "assistant", "content": content})
        if response.stop_reason == "refusal":
            return "Sorry, I can't help with that. Please use the IBC app.", messages
        if response.stop_reason != "tool_use":
            return _speech(content) or "Okay.", messages

        results = []
        for block in content:
            if block.get("type") == "tool_use":
                text, is_error = run_tool(user, block["name"], block.get("input") or {})
                results.append(
                    {"type": "tool_result", "tool_use_id": block["id"], "content": text, "is_error": is_error}
                )
        messages.append({"role": "user", "content": results})

    return "Sorry, I got stuck. Please say it again in a different way.", messages
