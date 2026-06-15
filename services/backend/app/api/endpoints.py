from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from geoalchemy2 import WKTElement
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_db_session
from app.core import get_settings
from app.core.ws_manager import ws_manager
from app.crud.spatial import find_nearest_workers_by_coordinates
from app.models.enums import (
    AttachmentKindEnum,
    FeedbackReviewStatusEnum,
    HazardSourceEnum,
    HazardStatusEnum,
    KnowledgeCategoryEnum,
    RiskLevelEnum,
    WorkerStatusEnum,
    WorkOrderActionTypeEnum,
    WorkOrderStatusEnum,
)
from app.models.hazard import HazardAttachment, HazardRecord
from app.models.knowledge import KnowledgeBaseEntry
from app.models.transmission import AssetLedger, TransmissionLine
from app.models.work_order import (
    WorkOrder,
    WorkOrderFeedback,
    WorkOrderFeedbackAttachment,
)
from app.models.worker import Worker, WorkerLocationLog
from app.schemas import (
    DeleteResponse,
    HazardResponse,
    HazardUpdate,
    HazardUploadResponse,
    KnowledgeCreate,
    KnowledgeResponse,
    KnowledgeUpdate,
    LineCreate,
    LineResponse,
    LineUpdate,
    NearestWorkerResponse,
    TowerCreate,
    TowerResponse,
    TowerUpdate,
    WorkerCreate,
    WorkerLocationCreate,
    WorkerResponse,
    WorkerStatusUpdate,
    WorkerUpdate,
    WorkOrderCreate,
    WorkOrderFeedbackResponse,
    WorkOrderFeedbackSubmit,
    WorkOrderResponse,
    WorkOrderUpdate,
)
from app.services.analysis_dispatcher import schedule_feedback_review, schedule_hazard_analysis

router = APIRouter(prefix=get_settings().api_prefix)


def make_point(longitude: float, latitude: float) -> WKTElement:
    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


def parse_json_object(raw_value: str | None, field_name: str) -> dict[str, Any]:
    if not raw_value:
        return {}

    try:
        parsed = json.loads(raw_value)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} must be valid JSON",
        ) from exc

    if not isinstance(parsed, dict):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} must be a JSON object",
        )
    return parsed


async def commit_or_409(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Database constraint violation",
        ) from exc


async def flush_or_409(session: AsyncSession) -> None:
    try:
        await session.flush()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Database constraint violation",
        ) from exc


async def save_upload_file(upload_file: UploadFile, prefix: str) -> tuple[str, str, int]:
    settings = get_settings()
    settings.upload_dir.mkdir(parents=True, exist_ok=True)

    suffix = Path(upload_file.filename or "").suffix or ".bin"
    file_name = f"{prefix}-{uuid4().hex}{suffix}"
    target_path = settings.upload_dir / file_name
    data = await upload_file.read()
    target_path.write_bytes(data)
    return f"/static/uploads/{file_name}", file_name, len(data)


async def load_point_coordinates(
    session: AsyncSession,
    geom_column: Any,
    where_clause: Any,
) -> tuple[float | None, float | None]:
    row = (
        await session.execute(
            select(func.ST_Y(geom_column), func.ST_X(geom_column)).where(where_clause)
        )
    ).one_or_none()
    if row is None:
        return None, None
    return row[0], row[1]


def line_response(line: TransmissionLine) -> LineResponse:
    return LineResponse.model_validate(line)


def tower_response(
    tower: AssetLedger,
    latitude: float | None,
    longitude: float | None,
) -> TowerResponse:
    return TowerResponse(
        id=tower.id,
        line_id=tower.line_id,
        tower_code=tower.tower_code,
        tower_name=tower.tower_name,
        voltage_level=tower.voltage_level,
        jurisdiction=tower.jurisdiction,
        latitude=latitude,
        longitude=longitude,
        properties=tower.properties,
        created_at=tower.created_at,
        updated_at=tower.updated_at,
    )


def worker_response(
    worker: Worker,
    latitude: float | None,
    longitude: float | None,
) -> WorkerResponse:
    return WorkerResponse(
        id=worker.id,
        employee_code=worker.employee_code,
        name=worker.name,
        team_name=worker.team_name,
        role_label=worker.role_label,
        specialty=worker.specialty,
        status=worker.status,
        latitude=latitude,
        longitude=longitude,
        profile=worker.profile,
        last_seen_at=worker.last_seen_at,
        created_at=worker.created_at,
        updated_at=worker.updated_at,
    )


def hazard_response(
    hazard: HazardRecord,
    latitude: float | None,
    longitude: float | None,
) -> HazardResponse:
    return HazardResponse(
        id=hazard.id,
        tower_id=hazard.tower_id,
        reported_by_worker_id=hazard.reported_by_worker_id,
        source=hazard.source,
        status=hazard.status,
        title=hazard.title,
        description=hazard.description,
        hazard_type=hazard.hazard_type,
        risk_level=hazard.risk_level,
        confidence_score=hazard.confidence_score,
        latitude=latitude,
        longitude=longitude,
        primary_image_url=hazard.primary_image_url,
        edge_raw_result=hazard.edge_raw_result,
        weather_context=hazard.weather_context,
        fusion_context=hazard.fusion_context,
        captured_at=hazard.captured_at,
        created_at=hazard.created_at,
        updated_at=hazard.updated_at,
    )


@router.post("/lines", response_model=LineResponse, status_code=status.HTTP_201_CREATED)
async def create_line(
    payload: LineCreate,
    session: AsyncSession = Depends(get_db_session),
) -> LineResponse:
    line = TransmissionLine(**payload.model_dump())
    session.add(line)
    await commit_or_409(session)
    await session.refresh(line)
    return line_response(line)


@router.get("/lines", response_model=list[LineResponse])
async def list_lines(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[LineResponse]:
    rows = await session.scalars(
        select(TransmissionLine)
        .order_by(TransmissionLine.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return [line_response(line) for line in rows.all()]


@router.get("/lines/{line_id}", response_model=LineResponse)
async def get_line(
    line_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> LineResponse:
    line = await session.get(TransmissionLine, line_id)
    if line is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    return line_response(line)


@router.patch("/lines/{line_id}", response_model=LineResponse)
async def update_line(
    line_id: UUID,
    payload: LineUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> LineResponse:
    line = await session.get(TransmissionLine, line_id)
    if line is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    for field_name, value in payload.model_dump(exclude_unset=True).items():
        setattr(line, field_name, value)

    await commit_or_409(session)
    await session.refresh(line)
    return line_response(line)


@router.delete("/lines/{line_id}", response_model=DeleteResponse)
async def delete_line(
    line_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> DeleteResponse:
    line = await session.get(TransmissionLine, line_id)
    if line is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    await session.delete(line)
    await commit_or_409(session)
    return DeleteResponse(id=line_id)


@router.post("/towers", response_model=TowerResponse, status_code=status.HTTP_201_CREATED)
async def create_tower(
    payload: TowerCreate,
    session: AsyncSession = Depends(get_db_session),
) -> TowerResponse:
    if await session.get(TransmissionLine, payload.line_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Line not found")

    values = payload.model_dump(exclude={"latitude", "longitude"})
    tower = AssetLedger(
        **values,
        geom=make_point(payload.longitude, payload.latitude),
    )
    session.add(tower)
    await commit_or_409(session)
    await session.refresh(tower)
    return tower_response(tower, payload.latitude, payload.longitude)


@router.get("/towers", response_model=list[TowerResponse])
async def list_towers(
    line_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[TowerResponse]:
    stmt = (
        select(AssetLedger, func.ST_Y(AssetLedger.geom), func.ST_X(AssetLedger.geom))
        .order_by(AssetLedger.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if line_id is not None:
        stmt = stmt.where(AssetLedger.line_id == line_id)

    rows = (await session.execute(stmt)).all()
    return [tower_response(tower, latitude, longitude) for tower, latitude, longitude in rows]


@router.get("/towers/{tower_id}", response_model=TowerResponse)
async def get_tower(
    tower_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> TowerResponse:
    row = (
        await session.execute(
            select(AssetLedger, func.ST_Y(AssetLedger.geom), func.ST_X(AssetLedger.geom))
            .where(AssetLedger.id == tower_id)
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    tower, latitude, longitude = row
    return tower_response(tower, latitude, longitude)


@router.patch("/towers/{tower_id}", response_model=TowerResponse)
async def update_tower(
    tower_id: UUID,
    payload: TowerUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> TowerResponse:
    tower = await session.get(AssetLedger, tower_id)
    if tower is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    values = payload.model_dump(exclude_unset=True)
    latitude = values.pop("latitude", None)
    longitude = values.pop("longitude", None)

    if values.get("line_id") and await session.get(TransmissionLine, values["line_id"]) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Line not found")

    for field_name, value in values.items():
        setattr(tower, field_name, value)

    if latitude is not None or longitude is not None:
        current_lat, current_lng = await load_point_coordinates(
            session,
            AssetLedger.geom,
            AssetLedger.id == tower_id,
        )
        next_latitude = latitude if latitude is not None else current_lat
        next_longitude = longitude if longitude is not None else current_lng
        if next_latitude is None or next_longitude is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Both latitude and longitude are required",
            )
        tower.geom = make_point(next_longitude, next_latitude)

    await commit_or_409(session)
    await session.refresh(tower)
    latitude, longitude = await load_point_coordinates(
        session,
        AssetLedger.geom,
        AssetLedger.id == tower_id,
    )
    return tower_response(tower, latitude, longitude)


@router.delete("/towers/{tower_id}", response_model=DeleteResponse)
async def delete_tower(
    tower_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> DeleteResponse:
    tower = await session.get(AssetLedger, tower_id)
    if tower is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    await session.delete(tower)
    await commit_or_409(session)
    return DeleteResponse(id=tower_id)


@router.post("/workers", response_model=WorkerResponse, status_code=status.HTTP_201_CREATED)
async def create_worker(
    payload: WorkerCreate,
    session: AsyncSession = Depends(get_db_session),
) -> WorkerResponse:
    values = payload.model_dump(exclude={"latitude", "longitude"})
    worker = Worker(**values)
    if payload.latitude is not None and payload.longitude is not None:
        worker.current_geom = make_point(payload.longitude, payload.latitude)

    session.add(worker)
    await commit_or_409(session)
    await session.refresh(worker)
    return worker_response(worker, payload.latitude, payload.longitude)


@router.get("/workers/nearest", response_model=list[NearestWorkerResponse])
async def list_nearest_workers(
    lat: float,
    lng: float,
    limit: int = Query(default=3, ge=1, le=20),
    session: AsyncSession = Depends(get_db_session),
) -> list[NearestWorkerResponse]:
    matches = await find_nearest_workers_by_coordinates(
        session,
        latitude=lat,
        longitude=lng,
        limit=limit,
    )
    responses: list[NearestWorkerResponse] = []
    for worker, distance_meters in matches:
        latitude, longitude = await load_point_coordinates(
            session,
            Worker.current_geom,
            Worker.id == worker.id,
        )
        responses.append(
            NearestWorkerResponse(
                worker=worker_response(worker, latitude, longitude),
                distance_meters=distance_meters,
            )
        )
    return responses


@router.get("/workers", response_model=list[WorkerResponse])
async def list_workers(
    status_filter: WorkerStatusEnum | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[WorkerResponse]:
    stmt = (
        select(Worker, func.ST_Y(Worker.current_geom), func.ST_X(Worker.current_geom))
        .order_by(Worker.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if status_filter is not None:
        stmt = stmt.where(Worker.status == status_filter)

    rows = (await session.execute(stmt)).all()
    return [worker_response(worker, latitude, longitude) for worker, latitude, longitude in rows]


@router.get("/workers/{worker_id}", response_model=WorkerResponse)
async def get_worker(
    worker_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> WorkerResponse:
    row = (
        await session.execute(
            select(Worker, func.ST_Y(Worker.current_geom), func.ST_X(Worker.current_geom))
            .where(Worker.id == worker_id)
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    worker, latitude, longitude = row
    return worker_response(worker, latitude, longitude)


@router.patch("/workers/{worker_id}", response_model=WorkerResponse)
async def update_worker(
    worker_id: UUID,
    payload: WorkerUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> WorkerResponse:
    worker = await session.get(Worker, worker_id)
    if worker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    values = payload.model_dump(exclude_unset=True)
    latitude = values.pop("latitude", None)
    longitude = values.pop("longitude", None)
    for field_name, value in values.items():
        setattr(worker, field_name, value)

    if latitude is not None or longitude is not None:
        current_lat, current_lng = await load_point_coordinates(
            session,
            Worker.current_geom,
            Worker.id == worker_id,
        )
        next_latitude = latitude if latitude is not None else current_lat
        next_longitude = longitude if longitude is not None else current_lng
        if next_latitude is None or next_longitude is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Both latitude and longitude are required",
            )
        worker.current_geom = make_point(next_longitude, next_latitude)

    await commit_or_409(session)
    await session.refresh(worker)
    latitude, longitude = await load_point_coordinates(
        session,
        Worker.current_geom,
        Worker.id == worker_id,
    )
    return worker_response(worker, latitude, longitude)


@router.patch("/workers/{worker_id}/status", response_model=WorkerResponse)
async def update_worker_status(
    worker_id: UUID,
    payload: WorkerStatusUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> WorkerResponse:
    worker = await session.get(Worker, worker_id)
    if worker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    worker.status = payload.status
    worker.last_seen_at = datetime.now(UTC)
    await commit_or_409(session)
    await session.refresh(worker)
    latitude, longitude = await load_point_coordinates(
        session,
        Worker.current_geom,
        Worker.id == worker_id,
    )
    await ws_manager.broadcast_to_pc(
        {
            "type": "worker_status_changed",
            "payload": {"workerId": str(worker_id), "status": payload.status.value},
        }
    )
    return worker_response(worker, latitude, longitude)


@router.post("/workers/{worker_id}/location", response_model=WorkerResponse)
async def create_worker_location(
    worker_id: UUID,
    payload: WorkerLocationCreate,
    session: AsyncSession = Depends(get_db_session),
) -> WorkerResponse:
    worker = await session.get(Worker, worker_id)
    if worker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    geom = make_point(payload.longitude, payload.latitude)
    worker.current_geom = geom
    worker.last_seen_at = datetime.now(UTC)
    session.add(
        WorkerLocationLog(
            worker_id=worker_id,
            geom=geom,
            accuracy_meters=payload.accuracy_meters,
            speed_kmh=payload.speed_kmh,
            source=payload.source,
        )
    )
    await commit_or_409(session)
    await session.refresh(worker)
    return worker_response(worker, payload.latitude, payload.longitude)


@router.delete("/workers/{worker_id}", response_model=DeleteResponse)
async def delete_worker(
    worker_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> DeleteResponse:
    worker = await session.get(Worker, worker_id)
    if worker is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    await session.delete(worker)
    await commit_or_409(session)
    return DeleteResponse(id=worker_id)


@router.post("/hazards/upload", response_model=HazardUploadResponse)
async def upload_hazard(
    image: UploadFile = File(...),
    tower_id: UUID = Form(...),
    lat: float = Form(...),
    lng: float = Form(...),
    raw_edge_result: str = Form("{}"),
    description: str | None = Form(None),
    reported_by_worker_id: UUID | None = Form(None),
    session: AsyncSession = Depends(get_db_session),
) -> HazardUploadResponse:
    if await session.get(AssetLedger, tower_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tower not found")

    edge_result = parse_json_object(raw_edge_result, "raw_edge_result")
    image_url, file_name, file_size = await save_upload_file(image, "hazard")
    hazard = HazardRecord(
        tower_id=tower_id,
        reported_by_worker_id=reported_by_worker_id,
        source=HazardSourceEnum.EDGE_DETECTION,
        status=HazardStatusEnum.REPORTED,
        title=edge_result.get("title"),
        description=description,
        hazard_type=str(edge_result.get("label") or edge_result.get("hazard_type") or "unknown"),
        confidence_score=edge_result.get("conf") or edge_result.get("confidence_score"),
        reported_geom=make_point(lng, lat),
        primary_image_url=image_url,
        edge_raw_result=edge_result,
    )
    session.add(hazard)
    await flush_or_409(session)
    session.add(
        HazardAttachment(
            hazard_id=hazard.id,
            uploaded_by_worker_id=reported_by_worker_id,
            kind=AttachmentKindEnum.HAZARD_IMAGE,
            file_name=file_name,
            storage_url=image_url,
            content_type=image.content_type,
            file_size_bytes=file_size,
            extra_payload={"original_filename": image.filename},
        )
    )
    await commit_or_409(session)
    schedule_hazard_analysis(hazard.id)
    return HazardUploadResponse(
        status="success",
        message="已接收上报，后台智能分析中",
        hazard_id=hazard.id,
        image_url=image_url,
    )


@router.get("/hazards", response_model=list[HazardResponse])
async def list_hazards(
    status_filter: HazardStatusEnum | None = Query(default=None, alias="status"),
    risk_level: RiskLevelEnum | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[HazardResponse]:
    stmt = (
        select(HazardRecord, func.ST_Y(HazardRecord.reported_geom), func.ST_X(HazardRecord.reported_geom))
        .order_by(HazardRecord.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if status_filter is not None:
        stmt = stmt.where(HazardRecord.status == status_filter)
    if risk_level is not None:
        stmt = stmt.where(HazardRecord.risk_level == risk_level)

    rows = (await session.execute(stmt)).all()
    return [hazard_response(hazard, latitude, longitude) for hazard, latitude, longitude in rows]


@router.get("/hazards/{hazard_id}", response_model=HazardResponse)
async def get_hazard(
    hazard_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> HazardResponse:
    row = (
        await session.execute(
            select(
                HazardRecord,
                func.ST_Y(HazardRecord.reported_geom),
                func.ST_X(HazardRecord.reported_geom),
            ).where(HazardRecord.id == hazard_id)
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    hazard, latitude, longitude = row
    return hazard_response(hazard, latitude, longitude)


@router.patch("/hazards/{hazard_id}", response_model=HazardResponse)
async def update_hazard(
    hazard_id: UUID,
    payload: HazardUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> HazardResponse:
    hazard = await session.get(HazardRecord, hazard_id)
    if hazard is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    for field_name, value in payload.model_dump(exclude_unset=True).items():
        setattr(hazard, field_name, value)
    await commit_or_409(session)
    await session.refresh(hazard)
    latitude, longitude = await load_point_coordinates(
        session,
        HazardRecord.reported_geom,
        HazardRecord.id == hazard_id,
    )
    return hazard_response(hazard, latitude, longitude)


@router.post("/work-orders", response_model=WorkOrderResponse, status_code=status.HTTP_201_CREATED)
async def create_work_order(
    payload: WorkOrderCreate,
    session: AsyncSession = Depends(get_db_session),
) -> WorkOrderResponse:
    if await session.get(HazardRecord, payload.hazard_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard not found")
    if payload.assigned_worker_id and await session.get(Worker, payload.assigned_worker_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Worker not found")

    work_order = WorkOrder(**payload.model_dump())
    if work_order.status == WorkOrderStatusEnum.PENDING_ACCEPT:
        work_order.dispatched_at = datetime.now(UTC)
    session.add(work_order)
    await commit_or_409(session)
    await session.refresh(work_order)

    await ws_manager.broadcast_to_pc(
        {
            "type": "work_order_created",
            "payload": {"workOrderId": str(work_order.id)},
        }
    )
    if work_order.assigned_worker_id:
        await ws_manager.send_to_worker(
            str(work_order.assigned_worker_id),
            {
                "type": "work_order_assigned",
                "payload": {"workOrderId": str(work_order.id)},
            },
        )
    return WorkOrderResponse.model_validate(work_order)


@router.get("/work-orders", response_model=list[WorkOrderResponse])
async def list_work_orders(
    status_filter: WorkOrderStatusEnum | None = Query(default=None, alias="status"),
    assigned_worker_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[WorkOrderResponse]:
    stmt = (
        select(WorkOrder)
        .order_by(WorkOrder.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if status_filter is not None:
        stmt = stmt.where(WorkOrder.status == status_filter)
    if assigned_worker_id is not None:
        stmt = stmt.where(WorkOrder.assigned_worker_id == assigned_worker_id)
    rows = await session.scalars(stmt)
    return [WorkOrderResponse.model_validate(work_order) for work_order in rows.all()]


@router.get("/work-orders/{work_order_id}", response_model=WorkOrderResponse)
async def get_work_order(
    work_order_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> WorkOrderResponse:
    work_order = await session.get(WorkOrder, work_order_id)
    if work_order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    return WorkOrderResponse.model_validate(work_order)


@router.patch("/work-orders/{work_order_id}", response_model=WorkOrderResponse)
async def update_work_order(
    work_order_id: UUID,
    payload: WorkOrderUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> WorkOrderResponse:
    work_order = await session.get(WorkOrder, work_order_id)
    if work_order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    values = payload.model_dump(exclude_unset=True)
    if values.get("assigned_worker_id") and await session.get(Worker, values["assigned_worker_id"]) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Worker not found")

    for field_name, value in values.items():
        setattr(work_order, field_name, value)

    await commit_or_409(session)
    await session.refresh(work_order)
    return WorkOrderResponse.model_validate(work_order)


@router.delete("/work-orders/{work_order_id}", response_model=DeleteResponse)
async def delete_work_order(
    work_order_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> DeleteResponse:
    work_order = await session.get(WorkOrder, work_order_id)
    if work_order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    await session.delete(work_order)
    await commit_or_409(session)
    return DeleteResponse(id=work_order_id)


@router.post("/work-orders/{work_order_id}/feedback", response_model=WorkOrderFeedbackResponse)
async def submit_work_order_feedback(
    work_order_id: UUID,
    action_type: str = Form(...),
    remark: str | None = Form(None),
    assistance_requested: bool = Form(False),
    submitted_by_worker_id: UUID | None = Form(None),
    structured_payload: str = Form("{}"),
    after_images: list[UploadFile] | None = File(None),
    session: AsyncSession = Depends(get_db_session),
) -> WorkOrderFeedbackResponse:
    work_order = await session.get(WorkOrder, work_order_id)
    if work_order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    parsed_payload = parse_json_object(structured_payload, "structured_payload")
    try:
        action_enum = WorkOrderActionTypeEnum(action_type)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid action_type",
        ) from exc

    feedback = WorkOrderFeedback(
        work_order_id=work_order_id,
        submitted_by_worker_id=submitted_by_worker_id,
        action_type=action_enum,
        remark=remark,
        assistance_requested=assistance_requested,
        review_status=FeedbackReviewStatusEnum.SUBMITTED,
        structured_payload=parsed_payload,
    )
    session.add(feedback)
    await flush_or_409(session)

    for image in after_images or []:
        image_url, file_name, file_size = await save_upload_file(image, "after")
        session.add(
            WorkOrderFeedbackAttachment(
                feedback_id=feedback.id,
                kind=AttachmentKindEnum.AFTER_IMAGE,
                file_name=file_name,
                storage_url=image_url,
                content_type=image.content_type,
                file_size_bytes=file_size,
                annotations={"original_filename": image.filename},
            )
        )

    work_order.status = WorkOrderStatusEnum.PENDING_REVIEW
    await commit_or_409(session)
    await session.refresh(feedback)
    await ws_manager.broadcast_to_pc(
        {
            "type": "work_order_feedback_submitted",
            "payload": {
                "workOrderId": str(work_order_id),
                "feedbackId": str(feedback.id),
            },
        }
    )
    schedule_feedback_review(work_order_id, feedback.id)
    return WorkOrderFeedbackResponse.model_validate(feedback)


@router.post("/knowledge", response_model=KnowledgeResponse, status_code=status.HTTP_201_CREATED)
async def create_knowledge_entry(
    payload: KnowledgeCreate,
    session: AsyncSession = Depends(get_db_session),
) -> KnowledgeResponse:
    settings = get_settings()
    if len(payload.embedding) != settings.pgvector_dimensions:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"embedding must contain {settings.pgvector_dimensions} dimensions",
        )

    values = payload.model_dump(by_alias=False)
    metadata = values.pop("metadata")
    entry = KnowledgeBaseEntry(**values, chunk_metadata=metadata)
    session.add(entry)
    await commit_or_409(session)
    await session.refresh(entry)
    return KnowledgeResponse.model_validate(entry)


@router.get("/knowledge", response_model=list[KnowledgeResponse])
async def list_knowledge_entries(
    category: KnowledgeCategoryEnum | None = None,
    q: str | None = None,
    metadata_key: str | None = None,
    metadata_value: str | None = None,
    is_active: bool | None = True,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),
) -> list[KnowledgeResponse]:
    stmt = (
        select(KnowledgeBaseEntry)
        .order_by(KnowledgeBaseEntry.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if category is not None:
        stmt = stmt.where(KnowledgeBaseEntry.category == category)
    if is_active is not None:
        stmt = stmt.where(KnowledgeBaseEntry.is_active == is_active)
    if q:
        keyword = f"%{q}%"
        stmt = stmt.where(
            or_(
                KnowledgeBaseEntry.title.ilike(keyword),
                KnowledgeBaseEntry.content_chunk.ilike(keyword),
            )
        )
    if metadata_key and metadata_value is not None:
        stmt = stmt.where(
            KnowledgeBaseEntry.chunk_metadata.op("->>")(metadata_key) == metadata_value
        )

    rows = await session.scalars(stmt)
    return [KnowledgeResponse.model_validate(entry) for entry in rows.all()]


@router.get("/knowledge/{entry_id}", response_model=KnowledgeResponse)
async def get_knowledge_entry(
    entry_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> KnowledgeResponse:
    entry = await session.get(KnowledgeBaseEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    return KnowledgeResponse.model_validate(entry)


@router.patch("/knowledge/{entry_id}", response_model=KnowledgeResponse)
async def update_knowledge_entry(
    entry_id: UUID,
    payload: KnowledgeUpdate,
    session: AsyncSession = Depends(get_db_session),
) -> KnowledgeResponse:
    entry = await session.get(KnowledgeBaseEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    values = payload.model_dump(exclude_unset=True)
    if "embedding" in values and len(values["embedding"]) != get_settings().pgvector_dimensions:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"embedding must contain {get_settings().pgvector_dimensions} dimensions",
        )
    if "metadata" in values:
        entry.chunk_metadata = values.pop("metadata")
    for field_name, value in values.items():
        setattr(entry, field_name, value)

    await commit_or_409(session)
    await session.refresh(entry)
    return KnowledgeResponse.model_validate(entry)


@router.delete("/knowledge/{entry_id}", response_model=DeleteResponse)
async def delete_knowledge_entry(
    entry_id: UUID,
    session: AsyncSession = Depends(get_db_session),
) -> DeleteResponse:
    entry = await session.get(KnowledgeBaseEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)

    await session.delete(entry)
    await commit_or_409(session)
    return DeleteResponse(id=entry_id)
