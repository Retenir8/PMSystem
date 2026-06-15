from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    FeedbackReviewStatusEnum,
    HazardSourceEnum,
    HazardStatusEnum,
    KnowledgeCategoryEnum,
    RiskLevelEnum,
    WorkerStatusEnum,
    WorkOrderActionTypeEnum,
    WorkOrderStatusEnum,
)


class APIModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class DeleteResponse(APIModel):
    status: str = "deleted"
    id: UUID


class LineCreate(APIModel):
    line_code: str
    line_name: str
    voltage_level: int
    region: str | None = None
    jurisdiction: str | None = None
    properties: dict[str, Any] = Field(default_factory=dict)


class LineUpdate(APIModel):
    line_code: str | None = None
    line_name: str | None = None
    voltage_level: int | None = None
    region: str | None = None
    jurisdiction: str | None = None
    properties: dict[str, Any] | None = None


class LineResponse(LineCreate):
    id: UUID
    created_at: datetime
    updated_at: datetime


class TowerCreate(APIModel):
    line_id: UUID
    tower_code: str
    tower_name: str | None = None
    voltage_level: int
    jurisdiction: str | None = None
    latitude: float
    longitude: float
    properties: dict[str, Any] = Field(default_factory=dict)


class TowerUpdate(APIModel):
    line_id: UUID | None = None
    tower_code: str | None = None
    tower_name: str | None = None
    voltage_level: int | None = None
    jurisdiction: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    properties: dict[str, Any] | None = None


class TowerResponse(APIModel):
    id: UUID
    line_id: UUID
    tower_code: str
    tower_name: str | None
    voltage_level: int
    jurisdiction: str | None
    latitude: float | None
    longitude: float | None
    properties: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class WorkerCreate(APIModel):
    employee_code: str
    name: str
    team_name: str | None = None
    role_label: str | None = None
    specialty: str | None = None
    status: WorkerStatusEnum = WorkerStatusEnum.IDLE
    latitude: float | None = None
    longitude: float | None = None
    profile: dict[str, Any] = Field(default_factory=dict)


class WorkerUpdate(APIModel):
    employee_code: str | None = None
    name: str | None = None
    team_name: str | None = None
    role_label: str | None = None
    specialty: str | None = None
    status: WorkerStatusEnum | None = None
    latitude: float | None = None
    longitude: float | None = None
    profile: dict[str, Any] | None = None


class WorkerStatusUpdate(APIModel):
    status: WorkerStatusEnum


class WorkerLocationCreate(APIModel):
    latitude: float
    longitude: float
    accuracy_meters: float | None = None
    speed_kmh: float | None = None
    source: str = "gps"


class WorkerResponse(APIModel):
    id: UUID
    employee_code: str
    name: str
    team_name: str | None
    role_label: str | None
    specialty: str | None
    status: WorkerStatusEnum
    latitude: float | None
    longitude: float | None
    profile: dict[str, Any]
    last_seen_at: datetime
    created_at: datetime
    updated_at: datetime


class NearestWorkerResponse(APIModel):
    worker: WorkerResponse
    distance_meters: float


class HazardUpdate(APIModel):
    status: HazardStatusEnum | None = None
    title: str | None = None
    description: str | None = None
    hazard_type: str | None = None
    risk_level: RiskLevelEnum | None = None
    confidence_score: float | None = None
    weather_context: dict[str, Any] | None = None
    fusion_context: dict[str, Any] | None = None


class HazardResponse(APIModel):
    id: UUID
    tower_id: UUID | None
    reported_by_worker_id: UUID | None
    source: HazardSourceEnum
    status: HazardStatusEnum
    title: str | None
    description: str | None
    hazard_type: str
    risk_level: RiskLevelEnum | None
    confidence_score: float | None
    latitude: float | None
    longitude: float | None
    primary_image_url: str | None
    edge_raw_result: dict[str, Any]
    weather_context: dict[str, Any]
    fusion_context: dict[str, Any]
    captured_at: datetime
    created_at: datetime
    updated_at: datetime


class HazardUploadResponse(APIModel):
    status: str
    message: str
    hazard_id: UUID
    image_url: str


class WorkOrderCreate(APIModel):
    hazard_id: UUID
    assigned_worker_id: UUID | None = None
    work_order_code: str | None = None
    title: str | None = None
    summary: str
    status: WorkOrderStatusEnum = WorkOrderStatusEnum.PENDING_ACCEPT
    final_risk_level: RiskLevelEnum
    location_text: str | None = None
    agent_reasoning: dict[str, Any] = Field(default_factory=dict)
    dispatch_context: dict[str, Any] = Field(default_factory=dict)


class WorkOrderUpdate(APIModel):
    assigned_worker_id: UUID | None = None
    work_order_code: str | None = None
    title: str | None = None
    summary: str | None = None
    status: WorkOrderStatusEnum | None = None
    final_risk_level: RiskLevelEnum | None = None
    location_text: str | None = None
    agent_reasoning: dict[str, Any] | None = None
    dispatch_context: dict[str, Any] | None = None


class WorkOrderResponse(APIModel):
    id: UUID
    work_order_code: str | None
    hazard_id: UUID
    assigned_worker_id: UUID | None
    title: str | None
    summary: str
    status: WorkOrderStatusEnum
    final_risk_level: RiskLevelEnum
    location_text: str | None
    agent_reasoning: dict[str, Any]
    dispatch_context: dict[str, Any]
    dispatched_at: datetime | None
    accepted_at: datetime | None
    started_at: datetime | None
    due_at: datetime | None
    finished_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class WorkOrderFeedbackSubmit(APIModel):
    submitted_by_worker_id: UUID | None = None
    action_type: WorkOrderActionTypeEnum
    remark: str | None = None
    assistance_requested: bool = False
    structured_payload: dict[str, Any] = Field(default_factory=dict)


class WorkOrderFeedbackResponse(APIModel):
    id: UUID
    work_order_id: UUID
    submitted_by_worker_id: UUID | None
    action_type: WorkOrderActionTypeEnum
    remark: str | None
    assistance_requested: bool
    review_status: FeedbackReviewStatusEnum
    review_comment: str | None
    structured_payload: dict[str, Any]
    reviewed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class KnowledgeCreate(APIModel):
    category: KnowledgeCategoryEnum
    title: str | None = None
    content_chunk: str
    embedding: list[float]
    metadata: dict[str, Any] = Field(default_factory=dict)
    source_uri: str | None = None
    source_version: str | None = None
    is_active: bool = True


class KnowledgeUpdate(APIModel):
    category: KnowledgeCategoryEnum | None = None
    title: str | None = None
    content_chunk: str | None = None
    embedding: list[float] | None = None
    metadata: dict[str, Any] | None = Field(default=None)
    source_uri: str | None = None
    source_version: str | None = None
    is_active: bool | None = None


class KnowledgeResponse(APIModel):
    id: UUID
    category: KnowledgeCategoryEnum
    title: str | None
    content_chunk: str
    metadata: dict[str, Any] = Field(
        validation_alias="chunk_metadata",
        serialization_alias="metadata",
    )
    source_uri: str | None
    source_version: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime
