from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from geoalchemy2 import Geometry
from geoalchemy2.elements import WKBElement
from sqlalchemy import DateTime, Float, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    Base,
    JSONB_EMPTY_OBJECT,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    jsonb_object_default,
)
from app.models.enums import WORKER_STATUS_DB_ENUM, WorkerStatusEnum

if TYPE_CHECKING:
    from app.models.hazard import HazardAttachment, HazardRecord
    from app.models.work_order import WorkOrder, WorkOrderFeedback


class Worker(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "workers"
    __table_args__ = (
        Index("ix_workers_current_geom_gist", "current_geom", postgresql_using="gist"),
        Index("ix_workers_profile_gin", "profile", postgresql_using="gin"),
    )

    employee_code: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    team_name: Mapped[str | None] = mapped_column(String(128))
    role_label: Mapped[str | None] = mapped_column(String(128))
    specialty: Mapped[str | None] = mapped_column(String(128))
    status: Mapped[WorkerStatusEnum] = mapped_column(
        WORKER_STATUS_DB_ENUM,
        nullable=False,
        default=WorkerStatusEnum.IDLE,
        server_default=text("'idle'"),
    )
    current_geom: Mapped[WKBElement | None] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=False),
    )
    profile: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    location_logs: Mapped[list["WorkerLocationLog"]] = relationship(
        back_populates="worker",
        cascade="all, delete-orphan",
    )
    assigned_work_orders: Mapped[list["WorkOrder"]] = relationship(
        back_populates="assigned_worker"
    )
    reported_hazards: Mapped[list["HazardRecord"]] = relationship(
        back_populates="reported_by_worker"
    )
    submitted_feedbacks: Mapped[list["WorkOrderFeedback"]] = relationship(
        back_populates="submitted_by_worker"
    )
    uploaded_hazard_attachments: Mapped[list["HazardAttachment"]] = relationship(
        back_populates="uploaded_by_worker"
    )


class WorkerLocationLog(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "worker_location_logs"
    __table_args__ = (
        Index(
            "ix_worker_location_logs_worker_id_captured_at",
            "worker_id",
            "captured_at",
        ),
        Index("ix_worker_location_logs_geom_gist", "geom", postgresql_using="gist"),
    )

    worker_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id", ondelete="CASCADE"),
        nullable=False,
    )
    geom: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=False),
        nullable=False,
    )
    accuracy_meters: Mapped[float | None] = mapped_column(Float)
    speed_kmh: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="gps",
        server_default=text("'gps'"),
    )
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    worker: Mapped[Worker] = relationship(back_populates="location_logs")
