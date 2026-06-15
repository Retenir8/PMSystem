from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from geoalchemy2 import Geometry
from geoalchemy2.elements import WKBElement
from sqlalchemy import DateTime, Float, ForeignKey, Index, String, Text, func, text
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
    HAZARD_SOURCE_DB_ENUM,
    HAZARD_STATUS_DB_ENUM,
    RISK_LEVEL_DB_ENUM,
    AttachmentKindEnum,
    HazardSourceEnum,
    HazardStatusEnum,
    RiskLevelEnum,
)

if TYPE_CHECKING:
    from app.models.graph import GraphStateLog
    from app.models.transmission import AssetLedger
    from app.models.work_order import WorkOrder
    from app.models.worker import Worker


class HazardRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hazard_records"
    __table_args__ = (
        Index("ix_hazard_records_reported_geom_gist", "reported_geom", postgresql_using="gist"),
        Index("ix_hazard_records_status_risk", "status", "risk_level"),
        Index(
            "ix_hazard_records_edge_raw_result_gin",
            "edge_raw_result",
            postgresql_using="gin",
        ),
        Index(
            "ix_hazard_records_fusion_context_gin",
            "fusion_context",
            postgresql_using="gin",
        ),
    )

    tower_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("assets_ledger.id", ondelete="SET NULL"),
        nullable=True,
    )
    reported_by_worker_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id", ondelete="SET NULL"),
        nullable=True,
    )
    source: Mapped[HazardSourceEnum] = mapped_column(
        HAZARD_SOURCE_DB_ENUM,
        nullable=False,
        default=HazardSourceEnum.EDGE_DETECTION,
        server_default=text("'edge_detection'"),
    )
    status: Mapped[HazardStatusEnum] = mapped_column(
        HAZARD_STATUS_DB_ENUM,
        nullable=False,
        default=HazardStatusEnum.REPORTED,
        server_default=text("'reported'"),
    )
    title: Mapped[str | None] = mapped_column(String(128))
    description: Mapped[str | None] = mapped_column(Text)
    hazard_type: Mapped[str] = mapped_column(String(80), nullable=False)
    risk_level: Mapped[RiskLevelEnum | None] = mapped_column(RISK_LEVEL_DB_ENUM)
    confidence_score: Mapped[float | None] = mapped_column(Float)
    reported_geom: Mapped[WKBElement | None] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=False)
    )
    primary_image_url: Mapped[str | None] = mapped_column(String(512))
    edge_raw_result: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    weather_context: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    fusion_context: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    tower: Mapped["AssetLedger | None"] = relationship(back_populates="hazard_records")
    reported_by_worker: Mapped["Worker | None"] = relationship(
        back_populates="reported_hazards"
    )
    attachments: Mapped[list["HazardAttachment"]] = relationship(
        back_populates="hazard_record",
        cascade="all, delete-orphan",
    )
    work_orders: Mapped[list["WorkOrder"]] = relationship(back_populates="hazard_record")
    graph_state_logs: Mapped[list["GraphStateLog"]] = relationship(
        back_populates="hazard_record"
    )


class HazardAttachment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hazard_attachments"
    __table_args__ = (
        Index(
            "ix_hazard_attachments_hazard_id_kind",
            "hazard_id",
            "kind",
        ),
        Index(
            "ix_hazard_attachments_annotations_gin",
            "annotations",
            postgresql_using="gin",
        ),
    )

    hazard_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("hazard_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    uploaded_by_worker_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workers.id", ondelete="SET NULL"),
        nullable=True,
    )
    kind: Mapped[AttachmentKindEnum] = mapped_column(
        ATTACHMENT_KIND_DB_ENUM,
        nullable=False,
        default=AttachmentKindEnum.HAZARD_IMAGE,
        server_default=text("'hazard_image'"),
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
    extra_payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )

    hazard_record: Mapped[HazardRecord] = relationship(back_populates="attachments")
    uploaded_by_worker: Mapped["Worker | None"] = relationship(
        back_populates="uploaded_hazard_attachments"
    )
