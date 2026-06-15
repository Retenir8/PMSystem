from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    Base,
    JSONB_EMPTY_OBJECT,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    jsonb_object_default,
)
from app.models.enums import (
    ATTACHMENT_KIND_DB_ENUM,
    FEEDBACK_REVIEW_STATUS_DB_ENUM,
    RISK_LEVEL_DB_ENUM,
    WORK_ORDER_ACTION_DB_ENUM,
    WORK_ORDER_STATUS_DB_ENUM,
    AttachmentKindEnum,
    FeedbackReviewStatusEnum,
    RiskLevelEnum,
    WorkOrderActionTypeEnum,
    WorkOrderStatusEnum,
)

if TYPE_CHECKING:
    from app.models.graph import GraphStateLog
    from app.models.hazard import HazardRecord
    from app.models.worker import Worker


class WorkOrder(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "work_orders"
    __table_args__ = (
        Index("ix_work_orders_status_due_at", "status", "due_at"),
        Index(
            "ix_work_orders_agent_reasoning_gin",
            "agent_reasoning",
            postgresql_using="gin",
        ),
        Index(
            "ix_work_orders_dispatch_context_gin",
            "dispatch_context",
            postgresql_using="gin",
        ),
    )

    work_order_code: Mapped[str | None] = mapped_column(String(64), unique=True)
    hazard_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("hazard_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    assigned_worker_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str | None] = mapped_column(String(128))
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[WorkOrderStatusEnum] = mapped_column(
        WORK_ORDER_STATUS_DB_ENUM,
        nullable=False,
        default=WorkOrderStatusEnum.PENDING_ACCEPT,
        server_default=text("'pending_accept'"),
    )
    final_risk_level: Mapped[RiskLevelEnum] = mapped_column(
        RISK_LEVEL_DB_ENUM,
        nullable=False,
    )
    location_text: Mapped[str | None] = mapped_column(String(255))
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    agent_reasoning: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    dispatch_context: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )

    hazard_record: Mapped["HazardRecord"] = relationship(back_populates="work_orders")
    assigned_worker: Mapped["Worker | None"] = relationship(
        back_populates="assigned_work_orders"
    )
    feedbacks: Mapped[list["WorkOrderFeedback"]] = relationship(
        back_populates="work_order",
        cascade="all, delete-orphan",
    )
    graph_state_logs: Mapped[list["GraphStateLog"]] = relationship(
        back_populates="work_order"
    )


class WorkOrderFeedback(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "work_order_feedbacks"
    __table_args__ = (
        Index(
            "ix_work_order_feedbacks_work_order_id_created_at",
            "work_order_id",
            "created_at",
        ),
        Index(
            "ix_work_order_feedbacks_structured_payload_gin",
            "structured_payload",
            postgresql_using="gin",
        ),
    )

    work_order_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("work_orders.id", ondelete="CASCADE"),
        nullable=False,
    )
    submitted_by_worker_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id", ondelete="SET NULL"),
        nullable=True,
    )
    action_type: Mapped[WorkOrderActionTypeEnum] = mapped_column(
        WORK_ORDER_ACTION_DB_ENUM,
        nullable=False,
    )
    remark: Mapped[str | None] = mapped_column(Text)
    assistance_requested: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    review_status: Mapped[FeedbackReviewStatusEnum] = mapped_column(
        FEEDBACK_REVIEW_STATUS_DB_ENUM,
        nullable=False,
        default=FeedbackReviewStatusEnum.SUBMITTED,
        server_default=text("'submitted'"),
    )
    review_comment: Mapped[str | None] = mapped_column(Text)
    structured_payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    work_order: Mapped[WorkOrder] = relationship(back_populates="feedbacks")
    submitted_by_worker: Mapped["Worker | None"] = relationship(
        back_populates="submitted_feedbacks"
    )
    attachments: Mapped[list["WorkOrderFeedbackAttachment"]] = relationship(
        back_populates="feedback",
        cascade="all, delete-orphan",
    )


class WorkOrderFeedbackAttachment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "work_order_feedback_attachments"
    __table_args__ = (
        Index(
            "ix_work_order_feedback_attachments_feedback_id_kind",
            "feedback_id",
            "kind",
        ),
        Index(
            "ix_work_order_feedback_attachments_annotations_gin",
            "annotations",
            postgresql_using="gin",
        ),
    )

    feedback_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("work_order_feedbacks.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[AttachmentKindEnum] = mapped_column(
        ATTACHMENT_KIND_DB_ENUM,
        nullable=False,
        default=AttachmentKindEnum.AFTER_IMAGE,
        server_default=text("'after_image'"),
    )
    file_name: Mapped[str | None] = mapped_column(String(255))
    storage_url: Mapped[str] = mapped_column(String(512), nullable=False)
    content_type: Mapped[str | None] = mapped_column(String(128))
    file_size_bytes: Mapped[int | None] = mapped_column()
    checksum: Mapped[str | None] = mapped_column(String(128))
    annotations: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )

    feedback: Mapped[WorkOrderFeedback] = relationship(back_populates="attachments")
