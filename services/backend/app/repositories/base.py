from __future__ import annotations

from collections.abc import Sequence
from typing import Any, Generic, TypeVar
from uuid import UUID

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.models.base import Base

ModelT = TypeVar("ModelT", bound=Base)


class AsyncRepository(Generic[ModelT]):
    def __init__(self, session: AsyncSession, model: type[ModelT]) -> None:
        self.session = session
        self.model = model

    async def get(self, entity_id: UUID) -> ModelT | None:
        return await self.session.get(self.model, entity_id)

    async def list(
        self,
        *,
        filters: Sequence[ColumnElement[bool]] | None = None,
        order_by: Sequence[Any] | None = None,
        limit: int | None = None,
        offset: int | None = None,
    ) -> list[ModelT]:
        stmt: Select[tuple[ModelT]] = select(self.model)

        if filters:
            stmt = stmt.where(*filters)
        if order_by:
            stmt = stmt.order_by(*order_by)
        if offset is not None:
            stmt = stmt.offset(offset)
        if limit is not None:
            stmt = stmt.limit(limit)

        return list((await self.session.scalars(stmt)).all())

    async def create(self, *, refresh: bool = True, **values: Any) -> ModelT:
        instance = self.model(**values)
        self.session.add(instance)
        await self.session.flush()

        if refresh:
            await self.session.refresh(instance)

        return instance

    async def update(
        self,
        instance: ModelT,
        *,
        refresh: bool = True,
        **changes: Any,
    ) -> ModelT:
        for field_name, value in changes.items():
            setattr(instance, field_name, value)

        self.session.add(instance)
        await self.session.flush()

        if refresh:
            await self.session.refresh(instance)

        return instance

    async def delete(self, instance: ModelT, *, flush: bool = True) -> None:
        await self.session.delete(instance)
        if flush:
            await self.session.flush()
