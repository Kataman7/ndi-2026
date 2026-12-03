"""Human side of the assistant's proposals: the « Valider / Refuser » buttons.

Only the cockpit calls these routes; they are not MCP tools, so an assistant
cannot reach them through the MCP server. Extra locks:

- ``NAMIB_COCKPIT_PIN``: a decision needs this separate PIN (typed by the
  person, kept in the page's memory only). The MCP keys are not accepted here.
- a browser request coming from another site is refused (Origin check).
"""

from __future__ import annotations

import hmac
import os
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

from app.deps import Log, Now
from app.mcp_actions import ActionConflict, ActionError, get_desk
from app.mcp_activity import get_activity
from app.mcp_security import ANONYMOUS, get_security

PIN_ENV = "NAMIB_COCKPIT_PIN"
MIN_PIN_LENGTH = 16
HUMAN = "humain"

router = APIRouter(prefix="/api/mcp/actions", tags=["mcp"])


class ActionView(BaseModel):
    id: str
    tool: str
    summary: str
    status: str
    created_at: datetime
    expires_at: datetime
    decided_at: datetime | None = None
    result_ref: str | None = None


class ActionList(BaseModel):
    pin_required: bool
    actions: list[ActionView]


class DecisionIn(BaseModel):
    decision: Literal["valider", "refuser"]


def _pin(request: Request) -> str:
    state = request.app.state
    if not hasattr(state, "cockpit_pin"):
        state.cockpit_pin = os.environ.get(PIN_ENV, "")
    return state.cockpit_pin


def _same_site(request: Request) -> bool:
    origin = request.headers.get("origin")
    return not origin or urlsplit(origin).netloc == request.headers.get("host", "")


@router.get("")
def list_actions(request: Request, now: Now) -> ActionList:
    actions = [ActionView(**a.public()) for a in get_desk(request).recent(now())]
    return ActionList(pin_required=True, actions=actions)


@router.post("/{action_id}/decision")
def decide(
    action_id: str,
    data: DecisionIn,
    request: Request,
    now: Now,
    log: Log,
    x_cockpit_pin: str | None = Header(default=None),
) -> ActionView:
    if not _same_site(request):
        raise HTTPException(403, "request from another site")
    pin = _pin(request)
    if len(pin) < MIN_PIN_LENGTH:
        raise HTTPException(503, "cockpit approval requires NAMIB_COCKPIT_PIN of at least 16 characters")
    matching_key = get_security(request).authenticate(f"Bearer {pin}")
    if matching_key is not None and matching_key.scope != ANONYMOUS:
        raise HTTPException(503, "cockpit approval requires a separate credential")
    if not hmac.compare_digest((x_cockpit_pin or "").encode(), pin.encode()):
        raise HTTPException(403, "wrong cockpit PIN")
    approve = data.decision == "valider"
    try:
        action = get_desk(request).decide(action_id, approve, now())
    except ActionConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    except ActionError as exc:
        raise HTTPException(404, str(exc)) from exc
    ref = f" {action.result_ref}" if action.result_ref else ""
    detail = f"{action.id} validée par l'humain{ref}" if approve else f"{action.id} refusée par l'humain"
    get_activity(request).add(now(), action.tool, HUMAN, "confirme" if approve else "annule", detail=detail)
    log.info("mcp action decided", component="mcp", action=action.id, tool=action.tool, decision=data.decision)
    return ActionView(**action.public())
