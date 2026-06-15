from __future__ import annotations

from typing import Any, Literal, TypedDict

RouteNode = Literal["agent_a", "agent_b", "end"]


class AgentState(TypedDict, total=False):
    hazard_id: str
    work_order_id: str | None
    feedback_id: str | None
    trace_id: str

    image_hazard_info: dict[str, Any]
    weather_info: dict[str, Any]
    ledger_info: dict[str, Any]
    worker_locations: list[dict[str, Any]]
    feedback: str | None

    risk_report: dict[str, Any] | None
    disposal_advice: dict[str, Any] | None
    work_order: dict[str, Any] | None

    review_explanation: str | None
    next_node: RouteNode
