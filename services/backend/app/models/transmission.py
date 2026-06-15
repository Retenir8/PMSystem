from __future__ import annotations

from typing import TYPE_CHECKING, Any

from geoalchemy2 import Geometry
from geoalchemy2.elements import WKBElement
from sqlalchemy import ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    Base,
    JSONB_EMPTY_OBJECT,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    jsonb_object_default,
)

if TYPE_CHECKING:
    from app.models.hazard import HazardRecord


class TransmissionLine(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "transmission_lines"
    __table_args__ = (
        Index(
            "ix_transmission_lines_properties_gin",
            "properties",
            postgresql_using="gin",
        ),
    )

    line_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    line_name: Mapped[str] = mapped_column(String(128), nullable=False)
    voltage_level: Mapped[int] = mapped_column(Integer, nullable=False)
    region: Mapped[str | None] = mapped_column(String(128))
    jurisdiction: Mapped[str | None] = mapped_column(String(128))
    properties: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )

    towers: Mapped[list["AssetLedger"]] = relationship(back_populates="line")


class AssetLedger(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "assets_ledger"
    __table_args__ = (
        Index("ix_assets_ledger_geom_gist", "geom", postgresql_using="gist"),
        Index(
            "ix_assets_ledger_properties_gin",
            "properties",
            postgresql_using="gin",
        ),
    )

    line_id: Mapped[Any] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("transmission_lines.id", ondelete="RESTRICT"),
        nullable=False,
    )
    tower_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    tower_name: Mapped[str | None] = mapped_column(String(128))
    voltage_level: Mapped[int] = mapped_column(Integer, nullable=False)
    jurisdiction: Mapped[str | None] = mapped_column(String(128))
    geom: Mapped[WKBElement] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=False),
        nullable=False,
    )
    properties: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )

    line: Mapped[TransmissionLine] = relationship(back_populates="towers")
    hazard_records: Mapped[list["HazardRecord"]] = relationship(
        back_populates="tower"
    )
