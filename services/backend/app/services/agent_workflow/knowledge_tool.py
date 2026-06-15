from __future__ import annotations

from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import KnowledgeCategoryEnum
from app.models.knowledge import KnowledgeBaseEntry


def _compact_entry(entry: KnowledgeBaseEntry) -> dict[str, Any]:
    return {
        "id": str(entry.id),
        "category": entry.category.value,
        "title": entry.title,
        "content_chunk": entry.content_chunk,
        "metadata": entry.chunk_metadata,
        "source_uri": entry.source_uri,
        "source_version": entry.source_version,
    }


def _keyword_terms(risk_report: dict[str, Any], hazard_type: str | None) -> list[str]:
    raw_terms = [
        hazard_type,
        risk_report.get("risk_level"),
        *risk_report.get("risk_factors", [])[:3],
    ]
    terms: list[str] = []
    for term in raw_terms:
        if not isinstance(term, str):
            continue
        normalized = term.strip()
        if normalized and normalized not in terms:
            terms.append(normalized)
    return terms


async def search_knowledge_base(
    session: AsyncSession,
    *,
    risk_report: dict[str, Any],
    hazard_type: str | None,
    limit: int = 4,
) -> list[dict[str, Any]]:
    """Keyword/metadata search now; pgvector retrieval can replace this later."""
    conditions = []
    if hazard_type:
        conditions.append(KnowledgeBaseEntry.chunk_metadata.op("->>")("hazard_type") == hazard_type)

    for term in _keyword_terms(risk_report, hazard_type):
        like_term = f"%{term}%"
        conditions.append(KnowledgeBaseEntry.title.ilike(like_term))
        conditions.append(KnowledgeBaseEntry.content_chunk.ilike(like_term))

    stmt = (
        select(KnowledgeBaseEntry)
        .where(KnowledgeBaseEntry.is_active.is_(True))
        .order_by(KnowledgeBaseEntry.created_at.desc())
        .limit(limit)
    )
    if conditions:
        stmt = stmt.where(or_(*conditions))

    rows = (await session.scalars(stmt)).all()
    if rows:
        return [_compact_entry(entry) for entry in rows]

    fallback_stmt = (
        select(KnowledgeBaseEntry)
        .where(KnowledgeBaseEntry.is_active.is_(True))
        .where(
            KnowledgeBaseEntry.category.in_(
                (KnowledgeCategoryEnum.SOP, KnowledgeCategoryEnum.REGULATION)
            )
        )
        .order_by(KnowledgeBaseEntry.created_at.desc())
        .limit(limit)
    )
    return [_compact_entry(entry) for entry in (await session.scalars(fallback_stmt)).all()]
