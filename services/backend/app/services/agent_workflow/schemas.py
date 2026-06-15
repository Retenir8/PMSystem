from __future__ import annotations

from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

RiskLevelValue = Literal["critical", "high", "medium", "low"]


class AgentOutputModel(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)


class RiskAssessmentReport(AgentOutputModel):
    risk_level: RiskLevelValue
    risk_score: int = Field(
        default=50,
        ge=0,
        le=100,
        validation_alias=AliasChoices("risk_score", "score"),
    )
    risk_factors: list[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("risk_factors", "factors", "reasons"),
    )
    physical_analysis: str = Field(
        default="",
        validation_alias=AliasChoices(
            "physical_analysis",
            "risk_assessment",
            "risk_analysis",
            "analysis",
            "explanation",
        ),
    )


class DisposalRecommendation(AgentOutputModel):
    standard_actions: list[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("standard_actions", "actions", "steps"),
    )
    required_tools: list[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("required_tools", "tools_required", "tools"),
    )
    safety_notes: str = Field(
        default="",
        validation_alias=AliasChoices("safety_notes", "precautions", "notes"),
    )
    knowledge_refs: list[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("knowledge_refs", "references", "refs"),
    )


class WorkOrderDraft(AgentOutputModel):
    final_risk_level: RiskLevelValue = "medium"
    assigned_worker_id: str = Field(
        default="",
        validation_alias=AliasChoices("assigned_worker_id", "worker_id", "assignee_id"),
    )
    title: str = "现场处置任务"
    task_description: str = Field(
        default="请按现场标准流程完成核查、处置和复拍。",
        validation_alias=AliasChoices("task_description", "summary", "description"),
    )
    execution_deadline: str = Field(
        default="",
        validation_alias=AliasChoices("execution_deadline", "deadline", "due_at"),
    )
    dispatch_reason: str = Field(
        default="根据风险等级和现场人员位置生成派单。",
        validation_alias=AliasChoices("dispatch_reason", "reason"),
    )


class ReviewDecision(AgentOutputModel):
    review_explanation: str = Field(
        default="反馈未指出需要重查的风险或方案问题。",
        validation_alias=AliasChoices("review_explanation", "explanation", "reason"),
    )
    next_node: Literal["agent_a", "agent_b", "end"] = "end"
