from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import mimetypes
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib import error as urllib_error
from urllib import request as urllib_request
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import Settings, get_settings
from app.core.ws_manager import ws_manager
from app.crud.spatial import find_nearest_workers_by_coordinates
from app.db.session import AsyncSessionFactory
from app.models.enums import (
    FeedbackReviewStatusEnum,
    GraphNodeStatusEnum,
    HazardStatusEnum,
    RiskLevelEnum,
    WorkerStatusEnum,
    WorkOrderStatusEnum,
)
from app.models.graph import GraphStateLog
from app.models.hazard import HazardRecord
from app.models.transmission import AssetLedger, TransmissionLine
from app.models.work_order import WorkOrder, WorkOrderFeedback
from app.models.worker import Worker

from .graph import AgentWorkflowGraph
from .knowledge_tool import search_knowledge_base
from .schemas import (
    DisposalRecommendation,
    ReviewDecision,
    RiskAssessmentReport,
    WorkOrderDraft,
)
from .state import AgentState


RISK_PROMPT = """你是输电线路安全风险研判智能体 A。
请融合端侧视觉结果、天气、线路台账和现场描述，输出结构化风险报告。
risk_level 必须是 critical/high/medium/low 之一；risk_score 为 0-100。
所有面向一线人员或中控展示的自然语言字段必须使用简体中文；枚举字段和 ID 字段按约定保留原值。"""

DISPOSAL_PROMPT = """你是输电线路知识检索与处置建议智能体 B。
请基于风险报告和知识库片段，输出标准处置动作、需要携带的工具和现场安全注意事项。
所有面向一线人员或中控展示的自然语言字段必须使用简体中文；枚举字段和 ID 字段按约定保留原值。"""

DISPATCH_PROMPT = """你是输电线路工单调度智能体 C。
请综合风险报告、处置建议和候选工人位置，选择最合适的工人，生成可直接派发的一线工单。
assigned_worker_id 必须来自候选工人列表；execution_deadline 请输出 ISO 8601 UTC 字符串。
所有面向一线人员或中控展示的自然语言字段必须使用简体中文；枚举字段、ID 字段和 ISO 时间字段按约定保留原值。"""

REVIEW_PROMPT = """你是输电线路任务反馈复核智能体 D。
如果反馈指出风险类型、等级或识别错误，next_node=agent_a。
如果反馈指出工具、处置方案、物料或流程不合适，next_node=agent_b。
如果反馈表示处置正常完成且无需重查，next_node=end。
所有面向一线人员或中控展示的自然语言字段必须使用简体中文；next_node 枚举值按约定保留原值。"""


def _safe_json(value: Any) -> Any:
    return json.loads(json.dumps(value, ensure_ascii=False, default=str))


def _state_hash(state: AgentState) -> str:
    payload = json.dumps(_safe_json(state), ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _uuid_or_none(value: str | None) -> UUID | None:
    if not value:
        return None
    try:
        return UUID(value)
    except ValueError:
        return None


def _risk_score_to_level(score: int) -> str:
    if score >= 90:
        return "critical"
    if score >= 72:
        return "high"
    if score >= 45:
        return "medium"
    return "low"


def _hours_for_risk(risk_level: str) -> int:
    return {
        "critical": 2,
        "high": 4,
        "medium": 24,
        "low": 72,
    }.get(risk_level, 24)


def _parse_deadline(value: str, risk_level: str) -> datetime:
    normalized = value.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(normalized)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    except ValueError:
        return datetime.now(UTC) + timedelta(hours=_hours_for_risk(risk_level))


def _text(value: Any, fallback: str = "") -> str:
    return value if isinstance(value, str) and value.strip() else fallback


class StructuredAgentResponder:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def complete(
        self,
        schema: type[RiskAssessmentReport]
        | type[DisposalRecommendation]
        | type[WorkOrderDraft]
        | type[ReviewDecision],
        *,
        prompt: str,
        payload: dict[str, Any],
        mock_result: RiskAssessmentReport
        | DisposalRecommendation
        | WorkOrderDraft
        | ReviewDecision,
    ) -> RiskAssessmentReport | DisposalRecommendation | WorkOrderDraft | ReviewDecision:
        mode = self.settings.agent_mode.lower()
        should_use_llm = mode == "llm" or (mode == "auto" and bool(self.settings.llm_api_key))
        if not should_use_llm:
            return mock_result

        try:
            return await self._complete_with_llm(schema, prompt=prompt, payload=payload)
        except Exception:
            if mode == "llm":
                raise
            return mock_result

    async def _complete_with_llm(
        self,
        schema: type[RiskAssessmentReport]
        | type[DisposalRecommendation]
        | type[WorkOrderDraft]
        | type[ReviewDecision],
        *,
        prompt: str,
        payload: dict[str, Any],
    ) -> RiskAssessmentReport | DisposalRecommendation | WorkOrderDraft | ReviewDecision:
        response = await asyncio.to_thread(
            self._post_chat_completion,
            schema=schema,
            prompt=prompt,
            payload=payload,
        )
        if isinstance(response, schema):
            return response
        if isinstance(response, dict):
            return schema.model_validate(response)

        return schema.model_validate(response)

    def _post_chat_completion(
        self,
        *,
        schema: type[RiskAssessmentReport]
        | type[DisposalRecommendation]
        | type[WorkOrderDraft]
        | type[ReviewDecision],
        prompt: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        if not self.settings.llm_base_url:
            raise ValueError("PMSYSTEM_LLM_BASE_URL is required for LLM agent mode")
        if not self.settings.llm_api_key:
            raise ValueError("PMSYSTEM_LLM_API_KEY is required for LLM agent mode")

        request_payload = {
            "model": self.settings.llm_model,
            "messages": [
                {
                    "role": "system",
                    "content": "\n".join(
                        [
                            prompt,
                            "你必须只返回一个严格 JSON 对象，不要使用 Markdown，不要添加解释文本。",
                            f"JSON Schema: {json.dumps(schema.model_json_schema(), ensure_ascii=False)}",
                        ]
                    ),
                },
                {
                    "role": "user",
                    "content": self._build_user_content(payload),
                },
            ],
            "temperature": 0.2,
            "max_tokens": 1600,
            "response_format": {"type": "json_object"},
        }
        url = f"{self.settings.llm_base_url.rstrip('/')}/chat/completions"
        request = urllib_request.Request(
            url,
            data=json.dumps(request_payload, ensure_ascii=False, default=str).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.settings.llm_api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )

        try:
            with urllib_request.urlopen(request, timeout=90) as response:
                response_payload = json.loads(response.read().decode("utf-8"))
        except urllib_error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"LLM request failed with HTTP {exc.code}: {detail[:800]}") from exc

        message = response_payload.get("choices", [{}])[0].get("message", {})
        raw_content = message.get("content") or message.get("reasoning_content") or ""
        raw_payload = self._extract_json_object(raw_content)
        if raw_payload is None:
            raise ValueError("LLM response did not contain a JSON object")
        return raw_payload

    def _build_user_content(self, payload: dict[str, Any]) -> str | list[dict[str, Any]]:
        image_data_url = self._image_data_url_from_payload(payload)
        text_content = json.dumps(payload, ensure_ascii=False, default=str)
        if not image_data_url:
            return text_content

        return [
            {
                "type": "text",
                "text": (
                    "请同时分析随附现场图片和以下结构化数据。"
                    "图片是移动端本次一键上报的原始隐患图，不要只依赖端侧分类结果。\n"
                    f"{text_content}"
                ),
            },
            {
                "type": "image_url",
                "image_url": {"url": image_data_url},
            },
        ]

    def _image_data_url_from_payload(self, payload: dict[str, Any]) -> str | None:
        image_info = payload.get("image_hazard_info")
        if not isinstance(image_info, dict):
            return None

        image_path = image_info.get("primary_image_url")
        if not isinstance(image_path, str) or not image_path.strip():
            return None

        file_path = self._resolve_uploaded_image_path(image_path)
        if file_path is None or not file_path.is_file():
            return None

        mime_type = mimetypes.guess_type(file_path.name)[0] or "image/jpeg"
        encoded = base64.b64encode(file_path.read_bytes()).decode("ascii")
        return f"data:{mime_type};base64,{encoded}"

    def _resolve_uploaded_image_path(self, image_path: str):
        normalized = image_path.strip()
        if normalized.startswith("/static/"):
            return self.settings.static_dir / normalized.removeprefix("/static/")
        if normalized.startswith("static/"):
            return self.settings.static_dir / normalized.removeprefix("static/")
        if normalized.startswith("/uploads/"):
            return self.settings.static_dir / normalized.removeprefix("/")
        if normalized.startswith("uploads/"):
            return self.settings.static_dir / normalized
        return None

    @staticmethod
    def _extract_json_object(raw_content: Any) -> dict[str, Any] | None:
        if isinstance(raw_content, list):
            raw_content = "\n".join(
                item.get("text", "") if isinstance(item, dict) else str(item)
                for item in raw_content
            )
        if not isinstance(raw_content, str) or not raw_content.strip():
            return None

        candidate = raw_content.strip()
        fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", candidate, re.DOTALL)
        if fenced:
            candidate = fenced.group(1)
        else:
            start = candidate.find("{")
            end = candidate.rfind("}")
            if start == -1 or end == -1 or end <= start:
                return None
            candidate = candidate[start : end + 1]

        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            return None
        return parsed if isinstance(parsed, dict) else None


class AgentWorkflowRuntime:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.responder = StructuredAgentResponder(self.settings)
        self.graph = AgentWorkflowGraph(
            {
                "agent_a": self.agent_a_node,
                "agent_b": self.agent_b_node,
                "agent_c": self.agent_c_node,
                "agent_d": self.agent_d_node,
            }
        )

    async def run_hazard_analysis(self, hazard_id: UUID) -> AgentState:
        async with AsyncSessionFactory() as session:
            state = await self._build_state_for_hazard(
                session,
                hazard_id,
                trace_id=f"hazard-{hazard_id}-{uuid4().hex[:8]}",
            )
        return await self.graph.run_initial(state)

    async def run_feedback_review(self, work_order_id: UUID, feedback_id: UUID) -> AgentState:
        async with AsyncSessionFactory() as session:
            work_order = await session.get(WorkOrder, work_order_id)
            feedback = await session.get(WorkOrderFeedback, feedback_id)
            if work_order is None or feedback is None:
                raise ValueError("Work order or feedback not found")

            state = await self._build_state_for_hazard(
                session,
                work_order.hazard_id,
                trace_id=f"feedback-{feedback_id}-{uuid4().hex[:8]}",
            )
            state["work_order_id"] = str(work_order.id)
            state["feedback_id"] = str(feedback.id)
            state["feedback"] = self._format_feedback(feedback)
            state["work_order"] = self._compact_work_order(work_order)
        return await self.graph.run_feedback(state)

    async def agent_a_node(self, state: AgentState) -> AgentState:
        return await self._run_node("agent_a", state, self._agent_a)

    async def agent_b_node(self, state: AgentState) -> AgentState:
        return await self._run_node("agent_b", state, self._agent_b)

    async def agent_c_node(self, state: AgentState) -> AgentState:
        return await self._run_node("agent_c", state, self._agent_c)

    async def agent_d_node(self, state: AgentState) -> AgentState:
        return await self._run_node("agent_d", state, self._agent_d)

    async def _run_node(
        self,
        node_name: str,
        state: AgentState,
        handler,
    ) -> AgentState:
        await self._log_node(state, node_name, GraphNodeStatusEnum.RUNNING)
        try:
            next_state = await handler(state)
        except Exception as exc:
            await self._log_node(
                state,
                node_name,
                GraphNodeStatusEnum.FAILED,
                error_payload={"message": str(exc), "type": exc.__class__.__name__},
            )
            raise

        await self._log_node(next_state, node_name, GraphNodeStatusEnum.COMPLETED)
        return next_state

    async def _agent_a(self, state: AgentState) -> AgentState:
        mock = self._mock_risk_report(state)
        report = await self.responder.complete(
            RiskAssessmentReport,
            prompt=RISK_PROMPT,
            payload={
                "image_hazard_info": state.get("image_hazard_info", {}),
                "weather_info": state.get("weather_info", {}),
                "ledger_info": state.get("ledger_info", {}),
                "feedback": state.get("feedback"),
            },
            mock_result=mock,
        )
        report = self._complete_risk_report(report, mock)
        report_payload = report.model_dump(mode="json")

        async with AsyncSessionFactory() as session:
            hazard = await session.get(HazardRecord, UUID(state["hazard_id"]))
            if hazard is None:
                raise ValueError("Hazard not found")

            fusion_context = dict(hazard.fusion_context or {})
            fusion_context.update(
                {
                    "trace_id": state["trace_id"],
                    "risk_score": report.risk_score,
                    "risk_report": report_payload,
                    "agent_a_summary": report.physical_analysis,
                }
            )
            hazard.risk_level = RiskLevelEnum(report.risk_level)
            hazard.fusion_context = fusion_context
            hazard.status = HazardStatusEnum.ANALYZING
            await self._sync_active_work_order_risk_levels(
                session,
                hazard.id,
                RiskLevelEnum(report.risk_level),
            )
            await session.commit()

        state["risk_report"] = report_payload
        return state

    async def _agent_b(self, state: AgentState) -> AgentState:
        risk_report = state.get("risk_report") or {}
        hazard_type = _text(state.get("image_hazard_info", {}).get("hazard_type"), "unknown")
        async with AsyncSessionFactory() as session:
            snippets = await search_knowledge_base(
                session,
                risk_report=risk_report,
                hazard_type=hazard_type,
            )

        mock = self._mock_disposal_advice(hazard_type, snippets)
        advice = await self.responder.complete(
            DisposalRecommendation,
            prompt=DISPOSAL_PROMPT,
            payload={
                "risk_report": risk_report,
                "hazard_type": hazard_type,
                "knowledge_snippets": snippets,
                "feedback": state.get("feedback"),
            },
            mock_result=mock,
        )
        advice = self._complete_disposal_advice(advice, mock)
        advice_payload = advice.model_dump(mode="json")

        async with AsyncSessionFactory() as session:
            hazard = await session.get(HazardRecord, UUID(state["hazard_id"]))
            if hazard is None:
                raise ValueError("Hazard not found")

            fusion_context = dict(hazard.fusion_context or {})
            fusion_context.update(
                {
                    "knowledge_advice": "；".join(advice.standard_actions),
                    "knowledge_tools": advice.required_tools,
                    "knowledge_safety_notes": advice.safety_notes,
                    "knowledge_refs": advice.knowledge_refs,
                    "agent_b_disposal_advice": advice_payload,
                }
            )
            hazard.fusion_context = fusion_context
            await session.commit()

        state["disposal_advice"] = advice_payload
        return state

    async def _agent_c(self, state: AgentState) -> AgentState:
        risk_report = state.get("risk_report") or {}
        disposal_advice = state.get("disposal_advice") or {}
        mock = self._mock_work_order(state)
        draft = await self.responder.complete(
            WorkOrderDraft,
            prompt=DISPATCH_PROMPT,
            payload={
                "risk_report": risk_report,
                "disposal_advice": disposal_advice,
                "worker_locations": state.get("worker_locations", []),
                "ledger_info": state.get("ledger_info", {}),
                "feedback": state.get("feedback"),
            },
            mock_result=mock,
        )
        draft = self._complete_work_order_draft(draft, mock)
        draft.final_risk_level = self._risk_level_from_state(state, draft.final_risk_level)
        work_order_payload = await self._persist_work_order(state, draft)
        state["work_order_id"] = work_order_payload["id"]
        state["work_order"] = work_order_payload
        return state

    async def _agent_d(self, state: AgentState) -> AgentState:
        mock = self._mock_review_decision(state)
        decision = await self.responder.complete(
            ReviewDecision,
            prompt=REVIEW_PROMPT,
            payload={
                "feedback": state.get("feedback"),
                "risk_report": state.get("risk_report"),
                "disposal_advice": state.get("disposal_advice"),
                "work_order": state.get("work_order"),
            },
            mock_result=mock,
        )
        decision = self._complete_review_decision(decision, mock)
        await self._persist_review_decision(state, decision)
        state["review_explanation"] = decision.review_explanation
        state["next_node"] = decision.next_node
        return state

    async def _build_state_for_hazard(
        self,
        session: AsyncSession,
        hazard_id: UUID,
        *,
        trace_id: str,
    ) -> AgentState:
        row = (
            await session.execute(
                select(
                    HazardRecord,
                    func.ST_Y(HazardRecord.reported_geom),
                    func.ST_X(HazardRecord.reported_geom),
                ).where(HazardRecord.id == hazard_id)
            )
        ).one_or_none()
        if row is None:
            raise ValueError("Hazard not found")

        hazard, latitude, longitude = row
        tower = await session.get(AssetLedger, hazard.tower_id) if hazard.tower_id else None
        line = await session.get(TransmissionLine, tower.line_id) if tower else None
        workers = await self._load_worker_locations(session, latitude, longitude)
        risk_report = None
        if isinstance(hazard.fusion_context, dict):
            risk_report = hazard.fusion_context.get("risk_report")

        return {
            "hazard_id": str(hazard.id),
            "trace_id": trace_id,
            "image_hazard_info": {
                "title": hazard.title,
                "description": hazard.description,
                "hazard_type": hazard.hazard_type,
                "confidence_score": hazard.confidence_score,
                "primary_image_url": hazard.primary_image_url,
                "latitude": latitude,
                "longitude": longitude,
                "edge_raw_result": hazard.edge_raw_result,
            },
            "weather_info": hazard.weather_context
            or {
                "weather_desc": "暂无实时天气，按常规巡检天气保守评估",
                "wind_scale": 3,
                "humidity": 60,
            },
            "ledger_info": {
                "tower_id": str(tower.id) if tower else None,
                "tower_code": tower.tower_code if tower else None,
                "tower_name": tower.tower_name if tower else None,
                "voltage_level": tower.voltage_level if tower else None,
                "jurisdiction": tower.jurisdiction if tower else None,
                "tower_properties": tower.properties if tower else {},
                "line_id": str(line.id) if line else None,
                "line_code": line.line_code if line else None,
                "line_name": line.line_name if line else None,
                "line_region": line.region if line else None,
                "line_properties": line.properties if line else {},
            },
            "worker_locations": workers,
            "feedback": None,
            "risk_report": risk_report if isinstance(risk_report, dict) else None,
            "disposal_advice": None,
            "work_order": None,
            "review_explanation": None,
            "next_node": "end",
        }

    async def _load_worker_locations(
        self,
        session: AsyncSession,
        latitude: float | None,
        longitude: float | None,
    ) -> list[dict[str, Any]]:
        if latitude is not None and longitude is not None:
            matches = await find_nearest_workers_by_coordinates(
                session,
                latitude=latitude,
                longitude=longitude,
                limit=5,
            )
            workers = []
            for worker, distance_meters in matches:
                worker_latitude, worker_longitude = await self._worker_coordinates(session, worker.id)
                workers.append(
                    self._compact_worker(worker, worker_latitude, worker_longitude, distance_meters)
                )
            if workers:
                return workers

        rows = (
            await session.execute(
                select(Worker, func.ST_Y(Worker.current_geom), func.ST_X(Worker.current_geom))
                .where(Worker.status == WorkerStatusEnum.IDLE)
                .where(Worker.current_geom.is_not(None))
                .limit(5)
            )
        ).all()
        return [
            self._compact_worker(worker, worker_latitude, worker_longitude, None)
            for worker, worker_latitude, worker_longitude in rows
        ]

    async def _worker_coordinates(
        self,
        session: AsyncSession,
        worker_id: UUID,
    ) -> tuple[float | None, float | None]:
        row = (
            await session.execute(
                select(func.ST_Y(Worker.current_geom), func.ST_X(Worker.current_geom)).where(
                    Worker.id == worker_id
                )
            )
        ).one_or_none()
        if row is None:
            return None, None
        return row[0], row[1]

    def _compact_worker(
        self,
        worker: Worker,
        latitude: float | None,
        longitude: float | None,
        distance_meters: float | None,
    ) -> dict[str, Any]:
        return {
            "id": str(worker.id),
            "employee_code": worker.employee_code,
            "name": worker.name,
            "team_name": worker.team_name,
            "role_label": worker.role_label,
            "specialty": worker.specialty,
            "status": worker.status.value,
            "latitude": latitude,
            "longitude": longitude,
            "distance_meters": distance_meters,
        }

    def _compact_work_order(self, work_order: WorkOrder) -> dict[str, Any]:
        return {
            "id": str(work_order.id),
            "work_order_code": work_order.work_order_code,
            "hazard_id": str(work_order.hazard_id),
            "assigned_worker_id": str(work_order.assigned_worker_id)
            if work_order.assigned_worker_id
            else None,
            "title": work_order.title,
            "summary": work_order.summary,
            "status": work_order.status.value,
            "final_risk_level": work_order.final_risk_level.value,
            "location_text": work_order.location_text,
            "agent_reasoning": work_order.agent_reasoning,
            "dispatch_context": work_order.dispatch_context,
        }

    def _format_feedback(self, feedback: WorkOrderFeedback) -> str:
        payload = feedback.structured_payload or {}
        return json.dumps(
            {
                "action_type": feedback.action_type.value,
                "remark": feedback.remark,
                "assistance_requested": feedback.assistance_requested,
                "structured_payload": payload,
            },
            ensure_ascii=False,
            default=str,
        )

    async def _persist_work_order(
        self,
        state: AgentState,
        draft: WorkOrderDraft,
    ) -> dict[str, Any]:
        async with AsyncSessionFactory() as session:
            hazard = await session.get(HazardRecord, UUID(state["hazard_id"]))
            if hazard is None:
                raise ValueError("Hazard not found")

            existing_order = None
            if state.get("work_order_id"):
                existing_order = await session.get(WorkOrder, UUID(state["work_order_id"]))
            if existing_order is None:
                existing_order = (
                    await session.scalars(
                        select(WorkOrder)
                        .where(WorkOrder.hazard_id == hazard.id)
                        .where(
                            WorkOrder.status.notin_(
                                (WorkOrderStatusEnum.CLOSED, WorkOrderStatusEnum.CANCELLED)
                            )
                        )
                        .order_by(WorkOrder.created_at.desc())
                        .limit(1)
                    )
                ).one_or_none()

            assigned_worker_id = self._validated_worker_id(
                draft.assigned_worker_id,
                state.get("worker_locations", []),
            )
            risk_level_value = self._risk_level_from_state(
                state,
                hazard.risk_level.value if hazard.risk_level else draft.final_risk_level,
            )
            draft.final_risk_level = risk_level_value
            risk_level = RiskLevelEnum(risk_level_value)
            due_at = _parse_deadline(draft.execution_deadline, risk_level_value)
            now = datetime.now(UTC)
            location_text = self._location_text(state)
            agent_reasoning = self._build_agent_reasoning(state)
            dispatch_context = self._build_dispatch_context(state, draft)
            status = (
                WorkOrderStatusEnum.REOPENED
                if state.get("feedback")
                else WorkOrderStatusEnum.PENDING_ACCEPT
            )

            if existing_order is None:
                work_order = WorkOrder(
                    work_order_code=self._work_order_code(hazard.id),
                    hazard_id=hazard.id,
                    assigned_worker_id=assigned_worker_id,
                    title=draft.title,
                    summary=draft.task_description,
                    status=status,
                    final_risk_level=risk_level,
                    location_text=location_text,
                    dispatched_at=now,
                    due_at=due_at,
                    agent_reasoning=agent_reasoning,
                    dispatch_context=dispatch_context,
                )
                session.add(work_order)
            else:
                work_order = existing_order
                if work_order.work_order_code is None:
                    work_order.work_order_code = self._work_order_code(hazard.id)
                work_order.assigned_worker_id = assigned_worker_id
                work_order.title = draft.title
                work_order.summary = draft.task_description
                work_order.status = status
                work_order.final_risk_level = risk_level
                work_order.location_text = location_text
                work_order.dispatched_at = now
                work_order.due_at = due_at
                work_order.agent_reasoning = agent_reasoning
                work_order.dispatch_context = dispatch_context

            hazard.status = HazardStatusEnum.DISPATCHED
            hazard.risk_level = risk_level
            fusion_context = dict(hazard.fusion_context or {})
            fusion_context["dispatch_suggestion"] = draft.dispatch_reason
            fusion_context["agent_c_work_order_draft"] = draft.model_dump(mode="json")
            hazard.fusion_context = fusion_context
            await self._sync_active_work_order_risk_levels(session, hazard.id, risk_level)
            await session.commit()
            await session.refresh(work_order)
            payload = self._compact_work_order(work_order)

        await ws_manager.broadcast_to_pc(
            {"type": "work_order_created", "payload": {"workOrderId": payload["id"]}}
        )
        if payload["assigned_worker_id"]:
            await ws_manager.send_to_worker(
                payload["assigned_worker_id"],
                {"type": "work_order_assigned", "payload": {"workOrderId": payload["id"]}},
            )
        return payload

    async def _persist_review_decision(
        self,
        state: AgentState,
        decision: ReviewDecision,
    ) -> None:
        work_order_id = _uuid_or_none(state.get("work_order_id"))
        feedback_id = _uuid_or_none(state.get("feedback_id"))
        if work_order_id is None or feedback_id is None:
            raise ValueError("Feedback review requires work_order_id and feedback_id")

        async with AsyncSessionFactory() as session:
            work_order = await session.get(WorkOrder, work_order_id)
            feedback = await session.get(WorkOrderFeedback, feedback_id)
            if work_order is None or feedback is None:
                raise ValueError("Work order or feedback not found")
            hazard = await session.get(HazardRecord, work_order.hazard_id)
            now = datetime.now(UTC)

            feedback.review_comment = decision.review_explanation
            feedback.reviewed_at = now
            if decision.next_node == "end":
                feedback.review_status = FeedbackReviewStatusEnum.ACCEPTED
                work_order.status = WorkOrderStatusEnum.CLOSED
                work_order.finished_at = work_order.finished_at or now
                work_order.closed_at = now
                if hazard is not None:
                    hazard.status = HazardStatusEnum.CLOSED
            else:
                feedback.review_status = FeedbackReviewStatusEnum.NEEDS_RECHECK
                work_order.status = WorkOrderStatusEnum.REOPENED
                if hazard is not None:
                    hazard.status = HazardStatusEnum.ANALYZING

            await session.commit()

    async def _log_node(
        self,
        state: AgentState,
        current_node: str,
        node_status: GraphNodeStatusEnum,
        *,
        error_payload: dict[str, Any] | None = None,
    ) -> None:
        async with AsyncSessionFactory() as session:
            log = GraphStateLog(
                trace_id=state.get("trace_id") or f"agent-{uuid4().hex}",
                hazard_id=_uuid_or_none(state.get("hazard_id")),
                work_order_id=_uuid_or_none(state.get("work_order_id")),
                current_node=current_node,
                node_status=node_status,
                state_payload=_safe_json(state),
                error_payload=error_payload or {},
                checkpoint_hash=_state_hash(state),
            )
            session.add(log)
            await session.commit()

    def _mock_risk_report(self, state: AgentState) -> RiskAssessmentReport:
        image_info = state.get("image_hazard_info", {})
        weather = state.get("weather_info", {})
        ledger = state.get("ledger_info", {})
        hazard_type = _text(image_info.get("hazard_type"), "unknown")
        confidence = image_info.get("confidence_score")
        confidence_score = float(confidence) if isinstance(confidence, int | float) else 0.65
        wind_scale = weather.get("wind_scale")
        voltage = ledger.get("voltage_level")

        score = 28 + int(confidence_score * 24)
        factors = [f"端侧识别类型为 {hazard_type}"]
        if isinstance(wind_scale, int | float) and wind_scale >= 6:
            score += 22
            factors.append(f"现场风力 {wind_scale} 级，异物摆动和作业风险升高")
        if isinstance(voltage, int | float) and voltage >= 500:
            score += 16
            factors.append(f"{voltage}kV 线路资产等级高")
        elif isinstance(voltage, int | float) and voltage >= 220:
            score += 10
            factors.append(f"{voltage}kV 输电线路需优先控制外破风险")
        if hazard_type in {"foreign_object", "foundation_settlement", "foundation_erosion"}:
            score += 18
        elif hazard_type in {"bird_nest", "tree_clearance"}:
            score += 12
        elif hazard_type in {"insulator_damage", "connector_hotspot"}:
            score += 10

        score = min(score, 100)
        risk_level = _risk_score_to_level(score)
        return RiskAssessmentReport(
            risk_level=risk_level,
            risk_score=score,
            risk_factors=factors,
            physical_analysis=(
                f"综合 {hazard_type} 隐患、气象条件和台账等级，当前风险评分为 {score}。"
                "建议先按高可信视觉结果进行现场安全复核，再决定是否带电处置。"
            ),
        )

    def _complete_risk_report(
        self,
        report: RiskAssessmentReport | DisposalRecommendation | WorkOrderDraft | ReviewDecision,
        fallback: RiskAssessmentReport,
    ) -> RiskAssessmentReport:
        report = RiskAssessmentReport.model_validate(report)
        if not report.risk_factors:
            report.risk_factors = fallback.risk_factors
        if not report.physical_analysis:
            report.physical_analysis = fallback.physical_analysis
        return report

    def _mock_disposal_advice(
        self,
        hazard_type: str,
        snippets: list[dict[str, Any]],
    ) -> DisposalRecommendation:
        tools_by_type = {
            "foreign_object": ["长绝缘杆", "绝缘手套", "防风牵引绳", "无人机复拍设备"],
            "bird_nest": ["绝缘杆", "防鸟刺", "封存袋", "安全围栏"],
            "tree_clearance": ["测距仪", "绝缘修枝工具", "警戒带", "协同联络单"],
            "insulator_damage": ["红外测温仪", "绝缘子检测仪", "无人机复拍设备"],
            "connector_hotspot": ["红外测温仪", "力矩扳手", "负荷记录终端"],
        }
        actions_by_type = {
            "foreign_object": ["复核异物位置和风偏方向", "确认安全距离后使用绝缘工具清除", "上传清除前后对比图"],
            "bird_nest": ["确认鸟巢位置和带电体距离", "拆除鸟巢并清理散落物", "补装防鸟装置并复拍"],
            "tree_clearance": ["测量树线距离", "联动属地单位修剪", "复核修剪后安全距离"],
        }
        refs = [
            _text(item.get("title"), _text(item.get("source_uri"), str(item.get("id"))))
            for item in snippets
        ]
        return DisposalRecommendation(
            standard_actions=actions_by_type.get(
                hazard_type,
                ["现场复核隐患状态", "按对应 SOP 执行处置", "上传处置后照片和备注"],
            ),
            required_tools=tools_by_type.get(
                hazard_type,
                ["绝缘杆", "移动终端", "现场补拍设备"],
            ),
            safety_notes="作业前确认电压等级、安全距离、天气变化和人员监护条件，异常时立即回退并请求中控复核。",
            knowledge_refs=refs,
        )

    def _complete_disposal_advice(
        self,
        advice: RiskAssessmentReport | DisposalRecommendation | WorkOrderDraft | ReviewDecision,
        fallback: DisposalRecommendation,
    ) -> DisposalRecommendation:
        advice = DisposalRecommendation.model_validate(advice)
        if not advice.standard_actions:
            advice.standard_actions = fallback.standard_actions
        if not advice.required_tools:
            advice.required_tools = fallback.required_tools
        if not advice.safety_notes:
            advice.safety_notes = fallback.safety_notes
        if not advice.knowledge_refs:
            advice.knowledge_refs = fallback.knowledge_refs
        return advice

    def _mock_work_order(self, state: AgentState) -> WorkOrderDraft:
        risk_report = state.get("risk_report") or {}
        advice = state.get("disposal_advice") or {}
        ledger = state.get("ledger_info", {})
        hazard_info = state.get("image_hazard_info", {})
        workers = state.get("worker_locations", [])
        assigned_worker_id = _text(workers[0].get("id") if workers else None)
        risk_level = _text(risk_report.get("risk_level"), "medium")
        title = f"处置 {_text(ledger.get('tower_code'), '目标塔位')} {_text(hazard_info.get('title'), _text(hazard_info.get('hazard_type'), '隐患'))}"
        actions = "；".join(advice.get("standard_actions", [])[:3])
        deadline = datetime.now(UTC) + timedelta(hours=_hours_for_risk(risk_level))
        return WorkOrderDraft(
            final_risk_level=risk_level,  # type: ignore[arg-type]
            assigned_worker_id=assigned_worker_id,
            title=title[:120],
            task_description=f"{title}。建议动作：{actions or '按现场标准流程核查处置'}。",
            execution_deadline=deadline.isoformat(),
            dispatch_reason=(
                f"优先选择最近待命工人 {workers[0].get('employee_code') if workers else '待调度'}。"
            ),
        )

    def _complete_work_order_draft(
        self,
        draft: RiskAssessmentReport | DisposalRecommendation | WorkOrderDraft | ReviewDecision,
        fallback: WorkOrderDraft,
    ) -> WorkOrderDraft:
        draft = WorkOrderDraft.model_validate(draft)
        if not draft.assigned_worker_id:
            draft.assigned_worker_id = fallback.assigned_worker_id
        if not draft.title:
            draft.title = fallback.title
        if not draft.task_description:
            draft.task_description = fallback.task_description
        if not draft.execution_deadline:
            draft.execution_deadline = fallback.execution_deadline
        if not draft.dispatch_reason:
            draft.dispatch_reason = fallback.dispatch_reason
        return draft

    def _mock_review_decision(self, state: AgentState) -> ReviewDecision:
        feedback_text = (state.get("feedback") or "").lower()
        if any(keyword in feedback_text for keyword in ("风险误判", "识别错", "类型错", "等级", "级别", "risk")):
            return ReviewDecision(
                review_explanation="反馈指向风险识别或等级判断可能有误，需要回到风险研判智能体重新融合研判。",
                next_node="agent_a",
            )
        if any(
            keyword in feedback_text
            for keyword in ("工具", "带错", "方案", "不对", "绝缘杆", "长度", "支援", "assistance_requested\": true")
        ):
            return ReviewDecision(
                review_explanation="反馈指向处置方案、工具或支援需求，需要回到处置建议智能体重新检索处置建议。",
                next_node="agent_b",
            )
        return ReviewDecision(
            review_explanation="反馈未指出风险或方案误判，处置资料可进入闭环归档。",
            next_node="end",
        )

    def _complete_review_decision(
        self,
        decision: RiskAssessmentReport | DisposalRecommendation | WorkOrderDraft | ReviewDecision,
        fallback: ReviewDecision,
    ) -> ReviewDecision:
        decision = ReviewDecision.model_validate(decision)
        if not decision.review_explanation:
            decision.review_explanation = fallback.review_explanation
        return decision

    def _validated_worker_id(
        self,
        candidate: str,
        worker_locations: list[dict[str, Any]],
    ) -> UUID | None:
        valid_ids = {_text(worker.get("id")) for worker in worker_locations}
        if candidate in valid_ids:
            return UUID(candidate)
        first_worker_id = _text(worker_locations[0].get("id") if worker_locations else None)
        return UUID(first_worker_id) if first_worker_id else None

    async def _sync_active_work_order_risk_levels(
        self,
        session: AsyncSession,
        hazard_id: UUID,
        risk_level: RiskLevelEnum,
    ) -> None:
        await session.execute(
            update(WorkOrder)
            .where(WorkOrder.hazard_id == hazard_id)
            .where(
                WorkOrder.status.notin_(
                    (WorkOrderStatusEnum.CLOSED, WorkOrderStatusEnum.CANCELLED)
                )
            )
            .values(final_risk_level=risk_level)
        )

    def _risk_level_from_state(self, state: AgentState, fallback: str = "medium") -> str:
        risk_report = state.get("risk_report") or {}
        candidates = [
            risk_report.get("risk_level"),
            (state.get("work_order") or {}).get("final_risk_level"),
            fallback,
        ]
        valid_values = {item.value for item in RiskLevelEnum}
        for candidate in candidates:
            value = _text(candidate)
            if value in valid_values:
                return value
        return RiskLevelEnum.MEDIUM.value

    def _location_text(self, state: AgentState) -> str:
        ledger = state.get("ledger_info", {})
        parts = [
            _text(ledger.get("line_region")),
            _text(ledger.get("jurisdiction")),
            _text(ledger.get("line_name")),
            _text(ledger.get("tower_code")),
        ]
        return " ".join(part for part in parts if part) or "现场位置待同步"

    def _build_agent_reasoning(self, state: AgentState) -> dict[str, Any]:
        risk_report = state.get("risk_report") or {}
        advice = state.get("disposal_advice") or {}
        return {
            "trace_id": state["trace_id"],
            "agent_a_risk_analysis": _text(risk_report.get("physical_analysis")),
            "agent_b_advice": "；".join(advice.get("standard_actions", [])),
            "tools_required": advice.get("required_tools", []),
            "precautions": [advice.get("safety_notes")] if advice.get("safety_notes") else [],
            "risk_report": risk_report,
            "disposal_advice": advice,
        }

    def _build_dispatch_context(self, state: AgentState, draft: WorkOrderDraft) -> dict[str, Any]:
        workers = state.get("worker_locations", [])
        return {
            "trace_id": state["trace_id"],
            "source": "agent-workflow",
            "dispatch_reason": draft.dispatch_reason,
            "nearest_workers": [
                {
                    "worker_id": worker.get("id"),
                    "employee_code": worker.get("employee_code"),
                    "distance_meters": worker.get("distance_meters"),
                }
                for worker in workers
            ],
            "review_explanation": state.get("review_explanation"),
        }

    def _work_order_code(self, hazard_id: UUID) -> str:
        return f"WO-AI-{datetime.now(UTC):%Y%m%d%H%M%S}-{hazard_id.hex[:6]}"


async def run_hazard_analysis(hazard_id: UUID) -> AgentState:
    return await AgentWorkflowRuntime().run_hazard_analysis(hazard_id)


async def run_feedback_review(work_order_id: UUID, feedback_id: UUID) -> AgentState:
    return await AgentWorkflowRuntime().run_feedback_review(work_order_id, feedback_id)
