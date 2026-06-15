from __future__ import annotations

from enum import Enum

from sqlalchemy import Enum as SQLEnum


def build_pg_enum(enum_cls: type[Enum], name: str) -> SQLEnum:
    return SQLEnum(
        enum_cls,
        name=name,
        values_callable=lambda members: [item.value for item in members],
    )


class WorkerStatusEnum(str, Enum):
    IDLE = "idle"
    BUSY = "busy"
    REST = "rest"
    OFFLINE = "offline"


class HazardSourceEnum(str, Enum):
    EDGE_DETECTION = "edge_detection"
    MANUAL_REPORT = "manual_report"
    SENSOR_FUSION = "sensor_fusion"


class HazardStatusEnum(str, Enum):
    REPORTED = "reported"
    ANALYZING = "analyzing"
    DISPATCHED = "dispatched"
    IN_PROGRESS = "in_progress"
    PENDING_REVIEW = "pending_review"
    CLOSED = "closed"
    REJECTED = "rejected"


class RiskLevelEnum(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class AttachmentKindEnum(str, Enum):
    HAZARD_IMAGE = "hazard_image"
    ANNOTATION = "annotation"
    BEFORE_IMAGE = "before_image"
    AFTER_IMAGE = "after_image"
    VOICE_NOTE = "voice_note"
    DOCUMENT = "document"


class KnowledgeCategoryEnum(str, Enum):
    REGULATION = "regulation"
    HISTORY_CASE = "history_case"
    SOP = "sop"
    INCIDENT_REVIEW = "incident_review"


class WorkOrderStatusEnum(str, Enum):
    PENDING_ACCEPT = "pending_accept"
    IN_PROGRESS = "in_progress"
    PENDING_REVIEW = "pending_review"
    CLOSED = "closed"
    REOPENED = "reopened"
    CANCELLED = "cancelled"


class WorkOrderActionTypeEnum(str, Enum):
    CLEARED = "cleared"
    REINFORCED = "reinforced"
    ISOLATED = "isolated"
    MONITORING = "monitoring"
    OTHER = "other"


class FeedbackReviewStatusEnum(str, Enum):
    SUBMITTED = "submitted"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    NEEDS_RECHECK = "needs_recheck"


class GraphNodeStatusEnum(str, Enum):
    RUNNING = "running"
    SUSPENDED = "suspended"
    FAILED = "failed"
    COMPLETED = "completed"


WORKER_STATUS_DB_ENUM = build_pg_enum(
    WorkerStatusEnum,
    "worker_status_enum",
)
HAZARD_SOURCE_DB_ENUM = build_pg_enum(
    HazardSourceEnum,
    "hazard_source_enum",
)
HAZARD_STATUS_DB_ENUM = build_pg_enum(
    HazardStatusEnum,
    "hazard_status_enum",
)
RISK_LEVEL_DB_ENUM = build_pg_enum(
    RiskLevelEnum,
    "risk_level_enum",
)
ATTACHMENT_KIND_DB_ENUM = build_pg_enum(
    AttachmentKindEnum,
    "attachment_kind_enum",
)
KNOWLEDGE_CATEGORY_DB_ENUM = build_pg_enum(
    KnowledgeCategoryEnum,
    "knowledge_category_enum",
)
WORK_ORDER_STATUS_DB_ENUM = build_pg_enum(
    WorkOrderStatusEnum,
    "work_order_status_enum",
)
WORK_ORDER_ACTION_DB_ENUM = build_pg_enum(
    WorkOrderActionTypeEnum,
    "work_order_action_type_enum",
)
FEEDBACK_REVIEW_STATUS_DB_ENUM = build_pg_enum(
    FeedbackReviewStatusEnum,
    "feedback_review_status_enum",
)
GRAPH_NODE_STATUS_DB_ENUM = build_pg_enum(
    GraphNodeStatusEnum,
    "graph_node_status_enum",
)
