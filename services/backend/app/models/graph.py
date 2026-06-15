from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import ForeignKey, Index, String, Text, text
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
    GRAPH_NODE_STATUS_DB_ENUM,
    GraphNodeStatusEnum,
)

if TYPE_CHECKING:
    from app.models.hazard import HazardRecord
    from app.models.work_order import WorkOrder


class GraphStateLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "graph_state_logs"
    __table_args__ = (
        Index("ix_graph_state_logs_trace_id_created_at", "trace_id", "created_at"),
        Index(
            "ix_graph_state_logs_hazard_id_created_at",
            "hazard_id",
            "created_at",
        ),
        Index(
            "ix_graph_state_logs_work_order_id_created_at",
            "work_order_id",
            "created_at",
        ),
        Index(
            "ix_graph_state_logs_state_payload_gin",
            "state_payload",
            postgresql_using="gin",
        ),
    )

    trace_id: Mapped[str] = mapped_column(String(100), nullable=False)
    hazard_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("hazard_records.id", ondelete="SET NULL"),
        nullable=True,
    )
    work_order_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("work_orders.id", ondelete="SET NULL"),
        nullable=True,
    )
    current_node: Mapped[str] = mapped_column(String(100), nullable=False)
    node_status: Mapped[GraphNodeStatusEnum] = mapped_column(
        GRAPH_NODE_STATUS_DB_ENUM,
        nullable=False,
        default=GraphNodeStatusEnum.RUNNING,
        server_default=text("'running'"),
    )
    state_payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    error_payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    checkpoint_hash: Mapped[str | None] = mapped_column(String(128))
    note: Mapped[str | None] = mapped_column(Text)

    hazard_record: Mapped["HazardRecord | None"] = relationship(
        back_populates="graph_state_logs"
    )
    work_order: Mapped["WorkOrder | None"] = relationship(
        back_populates="graph_state_logs"
    )
