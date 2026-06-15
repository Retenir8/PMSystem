from __future__ import annotations

import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from geoalchemy2.elements import WKTElement
from sqlalchemy import func, select

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core import get_settings
from app.db.session import AsyncSessionFactory
from app.models import (
    AssetLedger,
    HazardAttachment,
    HazardRecord,
    KnowledgeBaseEntry,
    TransmissionLine,
    WorkOrder,
    WorkOrderFeedback,
    Worker,
    WorkerLocationLog,
)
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


def point(longitude: float, latitude: float) -> WKTElement:
    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


def embedding(seed: int, dimensions: int) -> list[float]:
    return [round(((seed + index) % 37 + 1) / 1000, 6) for index in range(dimensions)]


async def get_one(session, model, *where):
    result = await session.execute(select(model).where(*where).limit(1))
    return result.scalar_one_or_none()


async def upsert_line(session, payload: dict[str, Any]) -> TransmissionLine:
    line = await get_one(
        session,
        TransmissionLine,
        TransmissionLine.line_code == payload["line_code"],
    )
    if line is None:
        line = TransmissionLine(line_code=payload["line_code"], line_name=payload["line_name"], voltage_level=payload["voltage_level"])
        session.add(line)

    for key, value in payload.items():
        setattr(line, key, value)

    await session.flush()
    return line


async def upsert_tower(session, payload: dict[str, Any]) -> AssetLedger:
    tower = await get_one(
        session,
        AssetLedger,
        AssetLedger.tower_code == payload["tower_code"],
    )
    if tower is None:
        tower = AssetLedger(
            line_id=payload["line_id"],
            tower_code=payload["tower_code"],
            voltage_level=payload["voltage_level"],
            geom=point(payload["longitude"], payload["latitude"]),
        )
        session.add(tower)

    for key, value in payload.items():
        if key in {"latitude", "longitude"}:
            continue
        setattr(tower, key, value)
    tower.geom = point(payload["longitude"], payload["latitude"])

    await session.flush()
    return tower


async def upsert_worker(session, payload: dict[str, Any]) -> Worker:
    worker = await get_one(
        session,
        Worker,
        Worker.employee_code == payload["employee_code"],
    )
    if worker is None:
        worker = Worker(employee_code=payload["employee_code"], name=payload["name"])
        session.add(worker)

    for key, value in payload.items():
        if key in {"latitude", "longitude"}:
            continue
        setattr(worker, key, value)
    worker.current_geom = point(payload["longitude"], payload["latitude"])
    worker.last_seen_at = datetime.now(timezone.utc)

    await session.flush()

    has_log = await get_one(
        session,
        WorkerLocationLog,
        WorkerLocationLog.worker_id == worker.id,
    )
    if has_log is None:
        session.add(
            WorkerLocationLog(
                worker_id=worker.id,
                geom=worker.current_geom,
                accuracy_meters=8.5,
                speed_kmh=0.0,
                source="seed",
            )
        )

    return worker


async def upsert_hazard(session, payload: dict[str, Any]) -> HazardRecord:
    hazard = await get_one(
        session,
        HazardRecord,
        HazardRecord.primary_image_url == payload["primary_image_url"],
    )
    if hazard is None:
        hazard = HazardRecord(
            tower_id=payload["tower_id"],
            hazard_type=payload["hazard_type"],
            primary_image_url=payload["primary_image_url"],
        )
        session.add(hazard)

    for key, value in payload.items():
        if key in {"latitude", "longitude"}:
            continue
        setattr(hazard, key, value)
    hazard.reported_geom = point(payload["longitude"], payload["latitude"])

    await session.flush()

    attachment = await get_one(
        session,
        HazardAttachment,
        HazardAttachment.hazard_id == hazard.id,
        HazardAttachment.storage_url == payload["primary_image_url"],
    )
    if attachment is None:
        session.add(
            HazardAttachment(
                hazard_id=hazard.id,
                uploaded_by_worker_id=payload.get("reported_by_worker_id"),
                kind=AttachmentKindEnum.HAZARD_IMAGE,
                file_name=payload["primary_image_url"].rsplit("/", 1)[-1],
                storage_url=payload["primary_image_url"],
                content_type="image/jpeg",
                annotations={
                    "label": payload["hazard_type"],
                    "source": "seed",
                },
            )
        )

    return hazard


async def upsert_work_order(session, payload: dict[str, Any]) -> WorkOrder:
    work_order = await get_one(
        session,
        WorkOrder,
        WorkOrder.work_order_code == payload["work_order_code"],
    )
    if work_order is None:
        work_order = WorkOrder(
            work_order_code=payload["work_order_code"],
            hazard_id=payload["hazard_id"],
            summary=payload["summary"],
            final_risk_level=payload["final_risk_level"],
        )
        session.add(work_order)

    for key, value in payload.items():
        setattr(work_order, key, value)

    await session.flush()
    return work_order


async def upsert_feedback(session, payload: dict[str, Any]) -> WorkOrderFeedback:
    feedback = await get_one(
        session,
        WorkOrderFeedback,
        WorkOrderFeedback.work_order_id == payload["work_order_id"],
    )
    if feedback is None:
        feedback = WorkOrderFeedback(
            work_order_id=payload["work_order_id"],
            action_type=payload["action_type"],
        )
        session.add(feedback)

    for key, value in payload.items():
        setattr(feedback, key, value)

    await session.flush()
    return feedback


async def upsert_knowledge(session, payload: dict[str, Any]) -> KnowledgeBaseEntry:
    entry = await get_one(
        session,
        KnowledgeBaseEntry,
        KnowledgeBaseEntry.title == payload["title"],
    )
    if entry is None:
        entry = KnowledgeBaseEntry(
            category=payload["category"],
            title=payload["title"],
            content_chunk=payload["content_chunk"],
            embedding=payload["embedding"],
        )
        session.add(entry)

    for key, value in payload.items():
        setattr(entry, key, value)

    await session.flush()
    return entry


async def seed() -> None:
    settings = get_settings()
    now = datetime.now(timezone.utc)

    async with AsyncSessionFactory() as session:
        line_220 = await upsert_line(
            session,
            {
                "line_code": "JL-220-QTJ-01",
                "line_name": "钱塘江 220kV 跨越线",
                "voltage_level": 220,
                "region": "浙江杭州",
                "jurisdiction": "杭州输电运检中心",
                "properties": {
                    "commissioned_year": 2018,
                    "line_length_km": 36.8,
                    "importance": "urban_core_supply",
                },
            },
        )
        line_500 = await upsert_line(
            session,
            {
                "line_code": "JL-500-ZB-02",
                "line_name": "浙北 500kV 主干线",
                "voltage_level": 500,
                "region": "浙江湖州",
                "jurisdiction": "湖州输电运检中心",
                "properties": {
                    "commissioned_year": 2015,
                    "line_length_km": 82.4,
                    "importance": "inter_city_backbone",
                },
            },
        )

        towers = {}
        for payload in [
            {
                "line_id": line_220.id,
                "tower_code": "T-104",
                "tower_name": "钱塘江线 104 号塔",
                "voltage_level": 220,
                "jurisdiction": "滨江班组",
                "latitude": 30.2369,
                "longitude": 120.1664,
                "properties": {"terrain_type": "river_crossing", "insulator_type": "FXBW-220", "maintenance_level": "A"},
            },
            {
                "line_id": line_220.id,
                "tower_code": "T-105",
                "tower_name": "钱塘江线 105 号塔",
                "voltage_level": 220,
                "jurisdiction": "滨江班组",
                "latitude": 30.2426,
                "longitude": 120.1742,
                "properties": {"terrain_type": "urban_greenbelt", "insulator_type": "FXBW-220", "maintenance_level": "B"},
            },
            {
                "line_id": line_220.id,
                "tower_code": "T-107",
                "tower_name": "钱塘江线 107 号塔",
                "voltage_level": 220,
                "jurisdiction": "西湖班组",
                "latitude": 30.2552,
                "longitude": 120.1478,
                "properties": {"terrain_type": "hillside", "insulator_type": "XP-160", "maintenance_level": "A"},
            },
            {
                "line_id": line_500.id,
                "tower_code": "T-205",
                "tower_name": "浙北主干线 205 号塔",
                "voltage_level": 500,
                "jurisdiction": "德清班组",
                "latitude": 30.5481,
                "longitude": 120.0626,
                "properties": {"terrain_type": "farmland", "insulator_type": "FXBW-500", "maintenance_level": "A"},
            },
            {
                "line_id": line_500.id,
                "tower_code": "T-206",
                "tower_name": "浙北主干线 206 号塔",
                "voltage_level": 500,
                "jurisdiction": "德清班组",
                "latitude": 30.5577,
                "longitude": 120.0812,
                "properties": {"terrain_type": "wetland", "insulator_type": "FXBW-500", "maintenance_level": "B"},
            },
        ]:
            tower = await upsert_tower(session, payload)
            towers[payload["tower_code"]] = tower

        workers = {}
        for payload in [
            {
                "employee_code": "WK-001",
                "name": "张伟",
                "team_name": "滨江应急一班",
                "role_label": "带电作业负责人",
                "specialty": "异物清除/鸟巢处置",
                "status": WorkerStatusEnum.IDLE,
                "latitude": 30.2392,
                "longitude": 120.1693,
                "profile": {"avatarLabel": "张", "shiftLabel": "白班", "onTimeRate": 0.96},
            },
            {
                "employee_code": "WK-002",
                "name": "李娜",
                "team_name": "滨江应急一班",
                "role_label": "安全监护员",
                "specialty": "登高监护/红外测温",
                "status": WorkerStatusEnum.IDLE,
                "latitude": 30.2476,
                "longitude": 120.1811,
                "profile": {"avatarLabel": "李", "shiftLabel": "白班", "onTimeRate": 0.94},
            },
            {
                "employee_code": "WK-003",
                "name": "王强",
                "team_name": "德清巡检二班",
                "role_label": "巡检班长",
                "specialty": "绝缘子更换/无人机复核",
                "status": WorkerStatusEnum.BUSY,
                "latitude": 30.5512,
                "longitude": 120.0701,
                "profile": {"avatarLabel": "王", "shiftLabel": "白班", "onTimeRate": 0.91},
            },
            {
                "employee_code": "WK-004",
                "name": "赵敏",
                "team_name": "西湖山地巡检组",
                "role_label": "无人机飞手",
                "specialty": "山地巡检/影像复核",
                "status": WorkerStatusEnum.REST,
                "latitude": 30.2519,
                "longitude": 120.1524,
                "profile": {"avatarLabel": "赵", "shiftLabel": "轮休", "onTimeRate": 0.9},
            },
            {
                "employee_code": "WK-005",
                "name": "陈宇",
                "team_name": "德清巡检二班",
                "role_label": "抢修技工",
                "specialty": "金具紧固/通道清障",
                "status": WorkerStatusEnum.IDLE,
                "latitude": 30.5633,
                "longitude": 120.0905,
                "profile": {"avatarLabel": "陈", "shiftLabel": "白班", "onTimeRate": 0.93},
            },
        ]:
            worker = await upsert_worker(session, payload)
            workers[payload["employee_code"]] = worker

        hazards = {}
        for payload in [
            {
                "tower_id": towers["T-104"].id,
                "reported_by_worker_id": workers["WK-001"].id,
                "source": HazardSourceEnum.EDGE_DETECTION,
                "status": HazardStatusEnum.DISPATCHED,
                "title": "T-104 鸟巢搭建隐患",
                "description": "边缘视觉模型识别横担附近存在鸟巢，风力升高时可能造成短接或异物跌落。",
                "hazard_type": "bird_nest",
                "risk_level": RiskLevelEnum.HIGH,
                "confidence_score": 0.94,
                "latitude": 30.2369,
                "longitude": 120.1664,
                "primary_image_url": "/static/uploads/seed/bird-nest-t104.jpg",
                "edge_raw_result": {"label": "鸟巢", "conf": 0.94, "bbox": [382, 126, 588, 311], "model": "yolov8n-edge"},
                "weather_context": {"temp": 27, "humidity": 78, "wind_scale": 6, "weather_desc": "阵风增强"},
                "fusion_context": {"seed_key": "seed-hazard-001", "risk_score": 86, "agent_a_summary": "高电压等级叠加大风天气，建议优先处置。"},
                "captured_at": now - timedelta(hours=3),
            },
            {
                "tower_id": towers["T-107"].id,
                "reported_by_worker_id": None,
                "source": HazardSourceEnum.EDGE_DETECTION,
                "status": HazardStatusEnum.ANALYZING,
                "title": "T-107 导线异物悬挂",
                "description": "无人机巡检发现导线下方有薄膜状异物，疑似农业地膜被风吹挂。",
                "hazard_type": "foreign_object",
                "risk_level": RiskLevelEnum.CRITICAL,
                "confidence_score": 0.91,
                "latitude": 30.2552,
                "longitude": 120.1478,
                "primary_image_url": "/static/uploads/seed/foreign-object-t107.jpg",
                "edge_raw_result": {"label": "异物悬挂", "conf": 0.91, "bbox": [214, 94, 461, 238], "model": "yolov8n-edge"},
                "weather_context": {"temp": 25, "humidity": 81, "wind_scale": 7, "weather_desc": "大风黄色预警"},
                "fusion_context": {"seed_key": "seed-hazard-002", "risk_score": 94, "agent_a_summary": "大风预警下异物摆动风险高，建议立即派单。"},
                "captured_at": now - timedelta(minutes=45),
            },
            {
                "tower_id": towers["T-205"].id,
                "reported_by_worker_id": workers["WK-003"].id,
                "source": HazardSourceEnum.MANUAL_REPORT,
                "status": HazardStatusEnum.PENDING_REVIEW,
                "title": "T-205 绝缘子伞裙破损",
                "description": "现场巡检发现复合绝缘子局部伞裙破损，已完成临时加固并等待复核。",
                "hazard_type": "insulator_damage",
                "risk_level": RiskLevelEnum.MEDIUM,
                "confidence_score": 0.87,
                "latitude": 30.5481,
                "longitude": 120.0626,
                "primary_image_url": "/static/uploads/seed/insulator-damage-t205.jpg",
                "edge_raw_result": {"label": "绝缘子破损", "conf": 0.87, "bbox": [106, 204, 274, 441], "model": "manual-review"},
                "weather_context": {"temp": 23, "humidity": 69, "wind_scale": 3, "weather_desc": "多云"},
                "fusion_context": {"seed_key": "seed-hazard-003", "risk_score": 62, "agent_a_summary": "当前气象平稳，按计划复核更换。"},
                "captured_at": now - timedelta(days=1, hours=2),
            },
        ]:
            hazard = await upsert_hazard(session, payload)
            hazards[payload["fusion_context"]["seed_key"]] = hazard

        wo_001 = await upsert_work_order(
            session,
            {
                "work_order_code": "WO-SEED-20260505-001",
                "hazard_id": hazards["seed-hazard-001"].id,
                "assigned_worker_id": workers["WK-001"].id,
                "title": "清除 T-104 鸟巢隐患",
                "summary": "携带绝缘杆、防鸟刺和安全围栏，优先清除横担附近鸟巢并复拍确认。",
                "status": WorkOrderStatusEnum.PENDING_ACCEPT,
                "final_risk_level": RiskLevelEnum.HIGH,
                "location_text": "浙江杭州滨江区钱塘江 220kV 跨越线 T-104",
                "dispatched_at": now - timedelta(hours=2, minutes=30),
                "due_at": now + timedelta(hours=3),
                "agent_reasoning": {
                    "agent_a_risk_analysis": "220kV 线路、鸟巢位置接近带电部位，阵风 6 级提高跌落和短接概率。",
                    "agent_b_advice": "按照带电异物清除规程执行，作业前确认安全距离和接地防护。",
                    "tools_required": ["绝缘杆", "防鸟刺", "安全围栏", "无人机复拍"],
                },
                "dispatch_context": {
                    "nearest_workers": ["WK-001", "WK-002"],
                    "dispatch_reason": "WK-001 距离最近且处于 idle。",
                },
            },
        )
        wo_002 = await upsert_work_order(
            session,
            {
                "work_order_code": "WO-SEED-20260505-002",
                "hazard_id": hazards["seed-hazard-003"].id,
                "assigned_worker_id": workers["WK-003"].id,
                "title": "复核 T-205 绝缘子破损处置",
                "summary": "核验临时加固效果，补充 after 图片并提交复核意见。",
                "status": WorkOrderStatusEnum.PENDING_REVIEW,
                "final_risk_level": RiskLevelEnum.MEDIUM,
                "location_text": "浙江湖州德清县浙北 500kV 主干线 T-205",
                "dispatched_at": now - timedelta(days=1),
                "accepted_at": now - timedelta(days=1, minutes=-15),
                "started_at": now - timedelta(hours=20),
                "finished_at": now - timedelta(hours=18),
                "due_at": now + timedelta(hours=8),
                "agent_reasoning": {
                    "agent_a_risk_analysis": "500kV 主干线设备等级高，但天气稳定且缺陷局部可控。",
                    "agent_b_advice": "按绝缘子缺陷复核 SOP 记录破损位置、长度和临时加固材料。",
                    "tools_required": ["红外测温仪", "绝缘子检测仪", "无人机复拍"],
                },
                "dispatch_context": {
                    "nearest_workers": ["WK-003", "WK-005"],
                    "dispatch_reason": "WK-003 已在现场执行初步处置。",
                },
            },
        )

        await upsert_feedback(
            session,
            {
                "work_order_id": wo_002.id,
                "submitted_by_worker_id": workers["WK-003"].id,
                "action_type": WorkOrderActionTypeEnum.REINFORCED,
                "remark": "已完成临时加固，破损区域未继续扩大，建议三日内安排停电窗口更换。",
                "assistance_requested": False,
                "review_status": FeedbackReviewStatusEnum.SUBMITTED,
                "structured_payload": {
                    "after_images": ["/static/uploads/seed/insulator-damage-t205-after.jpg"],
                    "material_used": ["绝缘绑扎带", "防水密封胶"],
                    "needs_recheck": True,
                },
            },
        )

        knowledge_payloads = [
            {
                "category": KnowledgeCategoryEnum.REGULATION,
                "title": "带电清除导线异物安全距离要求",
                "content_chunk": "执行带电异物清除作业前，应核验电压等级、风速、作业半径和绝缘工具状态。风力达到 6 级及以上时，应提高风险等级并优先采用无人机复核或延期作业策略。",
                "embedding": embedding(1, settings.pgvector_dimensions),
                "chunk_metadata": {"hazard_type": "foreign_object", "voltage": 220, "source": "seed-regulation"},
                "source_uri": "seed://regulations/live-line-foreign-object",
                "source_version": "2026-demo",
                "is_active": True,
            },
            {
                "category": KnowledgeCategoryEnum.SOP,
                "title": "鸟巢隐患处置 SOP",
                "content_chunk": "鸟巢位于横担、绝缘子串或导线附近时，应先判断是否存在幼鸟、是否接近带电体及天气变化。处置后需要安装防鸟装置并上传前后对比图。",
                "embedding": embedding(2, settings.pgvector_dimensions),
                "chunk_metadata": {"hazard_type": "bird_nest", "voltage": 220, "source": "seed-sop"},
                "source_uri": "seed://sop/bird-nest",
                "source_version": "2026-demo",
                "is_active": True,
            },
            {
                "category": KnowledgeCategoryEnum.HISTORY_CASE,
                "title": "大风天气异物悬挂历史案例",
                "content_chunk": "某 220kV 线路曾因农业薄膜在大风天气下缠绕导线导致跳闸。复盘建议是结合气象预警动态提升异物隐患优先级，并采用最近班组快速处置。",
                "embedding": embedding(3, settings.pgvector_dimensions),
                "chunk_metadata": {"hazard_type": "foreign_object", "weather": "wind", "source": "seed-case"},
                "source_uri": "seed://cases/windy-foreign-object",
                "source_version": "2026-demo",
                "is_active": True,
            },
            {
                "category": KnowledgeCategoryEnum.SOP,
                "title": "复合绝缘子伞裙破损复核要点",
                "content_chunk": "复合绝缘子伞裙破损应记录破损长度、位置、憎水性状态和是否有放电痕迹。若主干线路且设备运行年限超过 8 年，应建议纳入停电检修计划。",
                "embedding": embedding(4, settings.pgvector_dimensions),
                "chunk_metadata": {"hazard_type": "insulator_damage", "voltage": 500, "source": "seed-sop"},
                "source_uri": "seed://sop/insulator-damage",
                "source_version": "2026-demo",
                "is_active": True,
            },
        ]
        for payload in knowledge_payloads:
            await upsert_knowledge(session, payload)

        await session.commit()

        counts = {}
        for label, model in [
            ("lines", TransmissionLine),
            ("towers", AssetLedger),
            ("workers", Worker),
            ("hazards", HazardRecord),
            ("work_orders", WorkOrder),
            ("knowledge", KnowledgeBaseEntry),
        ]:
            result = await session.execute(select(func.count()).select_from(model))
            counts[label] = result.scalar_one()

    print("Seed data is ready.")
    for label, value in counts.items():
        print(f"{label}: {value}")


if __name__ == "__main__":
    from seed_jinan_data import seed as seed_jinan_data

    asyncio.run(seed_jinan_data())
