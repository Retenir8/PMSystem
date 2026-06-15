from __future__ import annotations

from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, Index, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core import get_settings
from app.models.base import (
    Base,
    JSONB_EMPTY_OBJECT,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    jsonb_object_default,
)
from app.models.enums import KNOWLEDGE_CATEGORY_DB_ENUM, KnowledgeCategoryEnum

EMBEDDING_DIMENSIONS = get_settings().pgvector_dimensions


class KnowledgeBaseEntry(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "knowledge_base"
    __table_args__ = (
        Index(
            "ix_knowledge_base_category_active",
            "category",
            "is_active",
        ),
        Index(
            "ix_knowledge_base_metadata_gin",
            "metadata",
            postgresql_using="gin",
        ),
        Index(
            "ix_knowledge_base_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    category: Mapped[KnowledgeCategoryEnum] = mapped_column(
        KNOWLEDGE_CATEGORY_DB_ENUM,
        nullable=False,
    )
    title: Mapped[str | None] = mapped_column(String(255))
    content_chunk: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(
        Vector(EMBEDDING_DIMENSIONS),
        nullable=False,
    )
    chunk_metadata: Mapped[dict[str, Any]] = mapped_column(
        "metadata",
        JSONB,
        nullable=False,
        default=jsonb_object_default,
        server_default=JSONB_EMPTY_OBJECT,
    )
    source_uri: Mapped[str | None] = mapped_column(String(512))
    source_version: Mapped[str | None] = mapped_column(String(64))
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
