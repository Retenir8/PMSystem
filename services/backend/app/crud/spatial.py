from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import WorkerStatusEnum
from app.models.worker import Worker


async def find_nearest_workers(
    db: AsyncSession,
    hazard_geom: str,
    limit: int = 3,
) -> list[Worker]:
    target_geom = func.ST_GeomFromText(hazard_geom, 4326)
    distance_expr = func.ST_DistanceSphere(Worker.current_geom, target_geom)

    stmt = (
        select(Worker)
        .where(Worker.status == WorkerStatusEnum.IDLE)
        .where(Worker.current_geom.is_not(None))
        .order_by(distance_expr.asc())
        .limit(limit)
    )
    return list((await db.scalars(stmt)).all())


async def find_nearest_workers_by_coordinates(
    db: AsyncSession,
    *,
    latitude: float,
    longitude: float,
    limit: int = 3,
) -> list[tuple[Worker, float]]:
    target_geom = func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326)
    distance_expr = func.ST_DistanceSphere(Worker.current_geom, target_geom)

    stmt = (
        select(Worker, distance_expr.label("distance_meters"))
        .where(Worker.status == WorkerStatusEnum.IDLE)
        .where(Worker.current_geom.is_not(None))
        .order_by(distance_expr.asc())
        .limit(limit)
    )
    rows = (await db.execute(stmt)).all()
    return [(worker, float(distance_meters or 0.0)) for worker, distance_meters in rows]
