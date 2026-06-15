from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from geoalchemy2.elements import WKBElement
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.models.enums import WorkerStatusEnum
from app.models.worker import Worker
from app.repositories.base import AsyncRepository


@dataclass(slots=True)
class NearbyWorkerMatch:
    worker: Worker
    distance_meters: float


class WorkerRepository(AsyncRepository[Worker]):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, Worker)

    async def find_nearest_workers(
        self,
        hazard_geom: WKBElement | ColumnElement[Any],
        *,
        limit: int = 3,
        eligible_statuses: Sequence[WorkerStatusEnum] = (WorkerStatusEnum.IDLE,),
    ) -> list[NearbyWorkerMatch]:
        distance_expr = func.ST_DistanceSphere(Worker.current_geom, hazard_geom)
        stmt = (
            select(Worker, distance_expr.label("distance_meters"))
            .where(Worker.current_geom.is_not(None))
            .order_by(distance_expr.asc())
            .limit(limit)
        )

        if eligible_statuses:
            stmt = stmt.where(Worker.status.in_(tuple(eligible_statuses)))

        rows = (await self.session.execute(stmt)).all()
        return [
            NearbyWorkerMatch(
                worker=worker,
                distance_meters=float(distance_meters or 0.0),
            )
            for worker, distance_meters in rows
        ]

    async def find_nearest_workers_by_coordinates(
        self,
        *,
        longitude: float,
        latitude: float,
        limit: int = 3,
        eligible_statuses: Sequence[WorkerStatusEnum] = (WorkerStatusEnum.IDLE,),
    ) -> list[NearbyWorkerMatch]:
        hazard_geom = func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326)
        return await self.find_nearest_workers(
            hazard_geom,
            limit=limit,
            eligible_statuses=eligible_statuses,
        )
