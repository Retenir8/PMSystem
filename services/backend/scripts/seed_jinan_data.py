from __future__ import annotations

import asyncio
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from geoalchemy2.elements import WKTElement
from sqlalchemy import delete, func, select

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

REPO_ROOT = BACKEND_DIR.parents[1]
WEB_ALERT_PLACEHOLDER_DIR = REPO_ROOT / "apps" / "web" / "public" / "alert-placeholders"
BACKEND_JINAN_UPLOAD_DIR = BACKEND_DIR / "static" / "uploads" / "jinan"

DEMO_ASSET_SOURCES = {
    "qh-003-bird-nest.jpg": "alert-bird-risk.jpg",
    "qh-007-foreign-object.jpg": "alert-foreign-object.jpg",
    "ly-004-hotspot.jpg": "alert-equipment.jpg",
    "ly-006-tree-clearance.jpg": "alert-foreign-object.jpg",
    "jt-002-insulator-damage.jpg": "alert-equipment.jpg",
    "jt-006-foundation-erosion.jpg": "alert-equipment.jpg",
    "jt-009-damper-shift.jpg": "alert-equipment.jpg",
    "mh-002-bird-activity.jpg": "alert-bird-risk.jpg",
    "mh-005-banner.jpg": "alert-foreign-object.jpg",
    "cq-001-tree.jpg": "alert-foreign-object.jpg",
    "cq-005-foundation.jpg": "alert-equipment.jpg",
    "zq-002-pollution.jpg": "alert-equipment.jpg",
    "zq-006-greenhouse-film.jpg": "alert-foreign-object.jpg",
    "zq-007-fog-false-alarm.jpg": "alert-fire.jpg",
    "wo-jn-20260514-004-after.jpg": "alert-equipment.jpg",
    "wo-jn-20260514-006-after.jpg": "alert-equipment.jpg",
    "wo-jn-20260514-009-after.jpg": "alert-foreign-object.jpg",
    "wo-jn-20260514-010-after.jpg": "alert-equipment.jpg",
}

from app.core import get_settings
from app.db.session import AsyncSessionFactory
from app.models import (
    AssetLedger,
    GraphStateLog,
    HazardAttachment,
    HazardRecord,
    KnowledgeBaseEntry,
    TransmissionLine,
    WorkOrder,
    WorkOrderFeedback,
    WorkOrderFeedbackAttachment,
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


def sync_demo_assets() -> None:
    BACKEND_JINAN_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    missing_sources: list[str] = []

    for target_name, source_name in DEMO_ASSET_SOURCES.items():
        source_path = WEB_ALERT_PLACEHOLDER_DIR / source_name
        target_path = BACKEND_JINAN_UPLOAD_DIR / target_name
        if not source_path.exists():
            missing_sources.append(str(source_path))
            continue

        shutil.copy2(source_path, target_path)

    if missing_sources:
        missing = ", ".join(missing_sources)
        raise FileNotFoundError(f"Missing demo asset sources: {missing}")


def point(longitude: float, latitude: float) -> WKTElement:
    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


def embedding(seed: int, dimensions: int) -> list[float]:
    return [round(((seed * 7 + index * 3) % 89 + 1) / 1000, 6) for index in range(dimensions)]


def route_point(
    start_lng: float,
    start_lat: float,
    end_lng: float,
    end_lat: float,
    index: int,
    total: int,
) -> tuple[float, float]:
    ratio = index / max(total - 1, 1)
    wave = ((index % 3) - 1) * 0.004
    longitude = start_lng + (end_lng - start_lng) * ratio + wave
    latitude = start_lat + (end_lat - start_lat) * ratio - wave / 2
    return round(longitude, 6), round(latitude, 6)


LINE_DEFINITIONS = [
    {
        "line_code": "JN-220-QH-01",
        "line_name": "济南鹊华 220kV 城东联络线",
        "voltage_level": 220,
        "region": "山东济南",
        "jurisdiction": "济南供电公司历城运检中心",
        "tower_prefix": "QH",
        "tower_count": 10,
        "route": (117.0203, 36.7042, 117.2268, 36.7335),
        "districts": ["天桥区", "历城区", "高新区"],
        "properties": {
            "line_length_km": 24.8,
            "importance": "city_east_supply",
            "terrain": "urban_river_corridor",
        },
    },
    {
        "line_code": "JN-110-LY-02",
        "line_name": "济南泺源 110kV 主城配网线",
        "voltage_level": 110,
        "region": "山东济南",
        "jurisdiction": "济南供电公司市中运检班",
        "tower_prefix": "LY",
        "tower_count": 8,
        "route": (116.9875, 36.6412, 117.1438, 36.6632),
        "districts": ["市中区", "历下区", "高新区"],
        "properties": {
            "line_length_km": 17.4,
            "importance": "downtown_distribution",
            "terrain": "dense_urban",
        },
    },
    {
        "line_code": "JN-500-JT-03",
        "line_name": "济南-泰安 500kV 南部通道",
        "voltage_level": 500,
        "region": "山东济南",
        "jurisdiction": "济南供电公司南部山区运检中心",
        "tower_prefix": "JT",
        "tower_count": 10,
        "route": (116.9182, 36.6035, 117.2824, 36.4631),
        "districts": ["长清区", "市中区", "南部山区"],
        "properties": {
            "line_length_km": 42.6,
            "importance": "inter_city_backbone",
            "terrain": "mountain_farmland",
        },
    },
    {
        "line_code": "JN-220-MH-04",
        "line_name": "济南明湖 220kV 北城环网线",
        "voltage_level": 220,
        "region": "山东济南",
        "jurisdiction": "济南供电公司天桥运检班",
        "tower_prefix": "MH",
        "tower_count": 7,
        "route": (116.9556, 36.6818, 117.0805, 36.7241),
        "districts": ["槐荫区", "天桥区", "历城区"],
        "properties": {
            "line_length_km": 15.9,
            "importance": "north_city_ring",
            "terrain": "railway_river_crossing",
        },
    },
    {
        "line_code": "JN-110-CQ-05",
        "line_name": "济南长清 110kV 西南供电线",
        "voltage_level": 110,
        "region": "山东济南",
        "jurisdiction": "济南供电公司长清运检班",
        "tower_prefix": "CQ",
        "tower_count": 6,
        "route": (116.7024, 36.5072, 116.9067, 36.5834),
        "districts": ["长清区", "槐荫区"],
        "properties": {
            "line_length_km": 22.1,
            "importance": "southwest_supply",
            "terrain": "suburb_hill",
        },
    },
    {
        "line_code": "JN-220-ZQ-06",
        "line_name": "济南章丘 220kV 东部新能源送出线",
        "voltage_level": 220,
        "region": "山东济南",
        "jurisdiction": "济南供电公司章丘运检中心",
        "tower_prefix": "ZQ",
        "tower_count": 7,
        "route": (117.3156, 36.7167, 117.5832, 36.7832),
        "districts": ["章丘区", "济阳区"],
        "properties": {
            "line_length_km": 31.2,
            "importance": "east_new_energy_export",
            "terrain": "farmland_wetland",
        },
    },
]

WORKERS = [
    ("JN-WK-001", "王志强", "历城带电作业一班", "带电作业负责人", "鸟巢清理/异物摘除", WorkerStatusEnum.IDLE, 117.1421, 36.6924),
    ("JN-WK-002", "刘明辉", "历城带电作业一班", "安全监护员", "登高监护/红外测温", WorkerStatusEnum.IDLE, 117.1812, 36.7085),
    ("JN-WK-003", "赵雪", "高新无人机巡检组", "无人机飞手", "通道巡检/影像复核", WorkerStatusEnum.BUSY, 117.2185, 36.7193),
    ("JN-WK-004", "李晨", "市中抢修班", "抢修技工", "导线异物/接续金具", WorkerStatusEnum.IDLE, 117.0315, 36.6506),
    ("JN-WK-005", "孙晓东", "历下运检班", "巡检班长", "主城配网巡视", WorkerStatusEnum.REST, 117.0802, 36.6625),
    ("JN-WK-006", "高宁", "南部山区运检中心", "山地巡检员", "山地线路/树障评估", WorkerStatusEnum.IDLE, 117.0442, 36.5427),
    ("JN-WK-007", "陈博", "南部山区运检中心", "应急抢修员", "绝缘子更换/金具紧固", WorkerStatusEnum.BUSY, 117.1864, 36.4982),
    ("JN-WK-008", "张媛", "天桥运检班", "数据复核员", "影像标注/缺陷复核", WorkerStatusEnum.IDLE, 117.0032, 36.6961),
    ("JN-WK-009", "马腾", "天桥运检班", "带电作业员", "跨河通道/防鸟装置", WorkerStatusEnum.IDLE, 117.0644, 36.7164),
    ("JN-WK-010", "周立", "长清运检班", "现场负责人", "西南供电通道", WorkerStatusEnum.IDLE, 116.7795, 36.5321),
    ("JN-WK-011", "韩磊", "长清运检班", "抢修技工", "杆塔基础/通道清障", WorkerStatusEnum.OFFLINE, 116.8661, 36.5712),
    ("JN-WK-012", "吴倩", "章丘运检中心", "无人机飞手", "新能源送出线路", WorkerStatusEnum.IDLE, 117.4027, 36.7422),
    ("JN-WK-013", "许峰", "章丘运检中心", "巡检班长", "湿地通道/农田线路", WorkerStatusEnum.BUSY, 117.5136, 36.7715),
    ("JN-WK-014", "郑浩", "济阳协同抢修队", "外协抢修员", "大风异物处置", WorkerStatusEnum.IDLE, 117.5612, 36.7968),
    ("JN-WK-015", "黄琳", "调度支撑组", "工单协调员", "多班组联动", WorkerStatusEnum.IDLE, 117.1188, 36.6758),
    ("JN-WK-016", "宋凯", "槐荫运检班", "巡检员", "城市通道巡视", WorkerStatusEnum.REST, 116.9393, 36.6595),
    ("JN-WK-017", "孟凡杰", "济南应急中心", "应急专家", "高风险复核", WorkerStatusEnum.IDLE, 117.1016, 36.6673),
    ("JN-WK-018", "罗佳", "配网综合班", "资料员", "台账维护/闭环审核", WorkerStatusEnum.IDLE, 117.0251, 36.6717),
]

HAZARDS = [
    {
        "key": "haz-qh-003-bird",
        "tower_code": "QH-003",
        "worker_code": "JN-WK-001",
        "source": HazardSourceEnum.EDGE_DETECTION,
        "status": HazardStatusEnum.DISPATCHED,
        "title": "QH-003 大明湖北侧鸟巢隐患",
        "description": "横担附近发现鸟巢，距带电部位较近，阵风天气下存在掉落和短接风险。",
        "hazard_type": "bird_nest",
        "risk_level": RiskLevelEnum.HIGH,
        "confidence_score": 0.93,
        "image": "/static/uploads/jinan/qh-003-bird-nest.jpg",
        "hours_ago": 2,
    },
    {
        "key": "haz-qh-007-foreign",
        "tower_code": "QH-007",
        "worker_code": "JN-WK-003",
        "source": HazardSourceEnum.EDGE_DETECTION,
        "status": HazardStatusEnum.ANALYZING,
        "title": "QH-007 高新区薄膜异物悬挂",
        "description": "无人机巡检发现导线下方有塑料薄膜随风摆动，可能继续上扬缠绕导线。",
        "hazard_type": "foreign_object",
        "risk_level": RiskLevelEnum.CRITICAL,
        "confidence_score": 0.91,
        "image": "/static/uploads/jinan/qh-007-foreign-object.jpg",
        "hours_ago": 1,
    },
    {
        "key": "haz-ly-004-hotspot",
        "tower_code": "LY-004",
        "worker_code": "JN-WK-004",
        "source": HazardSourceEnum.MANUAL_REPORT,
        "status": HazardStatusEnum.REPORTED,
        "title": "LY-004 接续金具温升异常",
        "description": "红外测温发现接续金具温度高于相邻相位，需复核负荷和连接状态。",
        "hazard_type": "connector_hotspot",
        "risk_level": RiskLevelEnum.MEDIUM,
        "confidence_score": 0.86,
        "image": "/static/uploads/jinan/ly-004-hotspot.jpg",
        "hours_ago": 4,
    },
    {
        "key": "haz-ly-006-tree",
        "tower_code": "LY-006",
        "worker_code": "JN-WK-005",
        "source": HazardSourceEnum.MANUAL_REPORT,
        "status": HazardStatusEnum.IN_PROGRESS,
        "title": "LY-006 市区绿化树障逼近",
        "description": "道路绿化树枝与边相导线水平距离不足，需与园林单位协同修剪。",
        "hazard_type": "tree_clearance",
        "risk_level": RiskLevelEnum.HIGH,
        "confidence_score": 0.88,
        "image": "/static/uploads/jinan/ly-006-tree-clearance.jpg",
        "hours_ago": 6,
    },
    {
        "key": "haz-jt-002-insulator",
        "tower_code": "JT-002",
        "worker_code": "JN-WK-006",
        "source": HazardSourceEnum.EDGE_DETECTION,
        "status": HazardStatusEnum.PENDING_REVIEW,
        "title": "JT-002 复合绝缘子伞裙破损",
        "description": "南部山区通道发现绝缘子伞裙局部破损，现场已临时加固并待复核。",
        "hazard_type": "insulator_damage",
        "risk_level": RiskLevelEnum.MEDIUM,
        "confidence_score": 0.84,
        "image": "/static/uploads/jinan/jt-002-insulator-damage.jpg",
        "hours_ago": 21,
    },
    {
        "key": "haz-jt-006-landslide",
        "tower_code": "JT-006",
        "worker_code": "JN-WK-007",
        "source": HazardSourceEnum.SENSOR_FUSION,
        "status": HazardStatusEnum.DISPATCHED,
        "title": "JT-006 山区塔基边坡冲刷",
        "description": "雨后塔基下侧排水沟冲刷明显，边坡稳定性需现场核查。",
        "hazard_type": "foundation_erosion",
        "risk_level": RiskLevelEnum.HIGH,
        "confidence_score": 0.79,
        "image": "/static/uploads/jinan/jt-006-foundation-erosion.jpg",
        "hours_ago": 8,
    },
    {
        "key": "haz-jt-009-drone",
        "tower_code": "JT-009",
        "worker_code": "JN-WK-007",
        "source": HazardSourceEnum.EDGE_DETECTION,
        "status": HazardStatusEnum.CLOSED,
        "title": "JT-009 防振锤移位",
        "description": "已复位防振锤并完成复拍，后续纳入月度复查。",
        "hazard_type": "damper_shift",
        "risk_level": RiskLevelEnum.LOW,
        "confidence_score": 0.76,
        "image": "/static/uploads/jinan/jt-009-damper-shift.jpg",
        "hours_ago": 38,
    },
    {
        "key": "haz-mh-002-bird",
        "tower_code": "MH-002",
        "worker_code": "JN-WK-008",
        "source": HazardSourceEnum.EDGE_DETECTION,
        "status": HazardStatusEnum.REPORTED,
        "title": "MH-002 跨铁路区段鸟害活动频繁",
        "description": "同一通道连续出现鸟类停留，建议增设防鸟刺并复核横担污染。",
        "hazard_type": "bird_activity",
        "risk_level": RiskLevelEnum.MEDIUM,
        "confidence_score": 0.82,
        "image": "/static/uploads/jinan/mh-002-bird-activity.jpg",
        "hours_ago": 3,
    },
    {
        "key": "haz-mh-005-foreign",
        "tower_code": "MH-005",
        "worker_code": "JN-WK-009",
        "source": HazardSourceEnum.MANUAL_REPORT,
        "status": HazardStatusEnum.IN_PROGRESS,
        "title": "MH-005 北城施工围挡彩条布飘挂",
        "description": "施工现场彩条布破损，部分已挂至地线附近，需联动施工方处理。",
        "hazard_type": "foreign_object",
        "risk_level": RiskLevelEnum.HIGH,
        "confidence_score": 0.89,
        "image": "/static/uploads/jinan/mh-005-banner.jpg",
        "hours_ago": 5,
    },
    {
        "key": "haz-cq-001-tree",
        "tower_code": "CQ-001",
        "worker_code": "JN-WK-010",
        "source": HazardSourceEnum.MANUAL_REPORT,
        "status": HazardStatusEnum.DISPATCHED,
        "title": "CQ-001 长清丘陵通道树障",
        "description": "丘陵道路边坡树木生长较快，距导线安全距离不足。",
        "hazard_type": "tree_clearance",
        "risk_level": RiskLevelEnum.MEDIUM,
        "confidence_score": 0.81,
        "image": "/static/uploads/jinan/cq-001-tree.jpg",
        "hours_ago": 7,
    },
    {
        "key": "haz-cq-005-foundation",
        "tower_code": "CQ-005",
        "worker_code": "JN-WK-011",
        "source": HazardSourceEnum.SENSOR_FUSION,
        "status": HazardStatusEnum.ANALYZING,
        "title": "CQ-005 基础沉降传感器预警",
        "description": "在线监测显示基础倾斜变化超过预警阈值，需要现场校核。",
        "hazard_type": "foundation_settlement",
        "risk_level": RiskLevelEnum.CRITICAL,
        "confidence_score": 0.87,
        "image": "/static/uploads/jinan/cq-005-foundation.jpg",
        "hours_ago": 1,
    },
    {
        "key": "haz-zq-002-pollution",
        "tower_code": "ZQ-002",
        "worker_code": "JN-WK-012",
        "source": HazardSourceEnum.EDGE_DETECTION,
        "status": HazardStatusEnum.REPORTED,
        "title": "ZQ-002 章丘农田区绝缘子积污",
        "description": "春耕扬尘后绝缘子表面污染加重，建议安排雨后或低负荷窗口清扫。",
        "hazard_type": "insulator_pollution",
        "risk_level": RiskLevelEnum.MEDIUM,
        "confidence_score": 0.78,
        "image": "/static/uploads/jinan/zq-002-pollution.jpg",
        "hours_ago": 10,
    },
    {
        "key": "haz-zq-006-foreign",
        "tower_code": "ZQ-006",
        "worker_code": "JN-WK-013",
        "source": HazardSourceEnum.MANUAL_REPORT,
        "status": HazardStatusEnum.PENDING_REVIEW,
        "title": "ZQ-006 大棚薄膜异物已清除待复核",
        "description": "农业大棚薄膜被大风吹挂至地线附近，现场已清除并上传 after 图。",
        "hazard_type": "foreign_object",
        "risk_level": RiskLevelEnum.HIGH,
        "confidence_score": 0.9,
        "image": "/static/uploads/jinan/zq-006-greenhouse-film.jpg",
        "hours_ago": 18,
    },
    {
        "key": "haz-zq-007-wetland",
        "tower_code": "ZQ-007",
        "worker_code": "JN-WK-014",
        "source": HazardSourceEnum.SENSOR_FUSION,
        "status": HazardStatusEnum.REJECTED,
        "title": "ZQ-007 湿地通道疑似烟雾误报",
        "description": "复核后确认为湿地晨雾与逆光造成的识别误报，暂不生成工单。",
        "hazard_type": "smoke_false_alarm",
        "risk_level": RiskLevelEnum.LOW,
        "confidence_score": 0.42,
        "image": "/static/uploads/jinan/zq-007-fog-false-alarm.jpg",
        "hours_ago": 12,
    },
]

WORK_ORDERS = [
    ("WO-JN-20260514-001", "haz-qh-003-bird", "JN-WK-001", "清除 QH-003 鸟巢隐患", WorkOrderStatusEnum.PENDING_ACCEPT, RiskLevelEnum.HIGH, 2, None),
    ("WO-JN-20260514-002", "haz-qh-007-foreign", "JN-WK-003", "处置 QH-007 薄膜异物", WorkOrderStatusEnum.PENDING_ACCEPT, RiskLevelEnum.CRITICAL, 1, None),
    ("WO-JN-20260514-003", "haz-ly-006-tree", "JN-WK-004", "协同修剪 LY-006 树障", WorkOrderStatusEnum.IN_PROGRESS, RiskLevelEnum.HIGH, 5, None),
    ("WO-JN-20260514-004", "haz-jt-002-insulator", "JN-WK-006", "复核 JT-002 绝缘子破损", WorkOrderStatusEnum.PENDING_REVIEW, RiskLevelEnum.MEDIUM, 20, WorkOrderActionTypeEnum.REINFORCED),
    ("WO-JN-20260514-005", "haz-jt-006-landslide", "JN-WK-007", "核查 JT-006 塔基边坡", WorkOrderStatusEnum.PENDING_ACCEPT, RiskLevelEnum.HIGH, 7, None),
    ("WO-JN-20260514-006", "haz-jt-009-drone", "JN-WK-007", "关闭 JT-009 防振锤移位", WorkOrderStatusEnum.CLOSED, RiskLevelEnum.LOW, 36, WorkOrderActionTypeEnum.REINFORCED),
    ("WO-JN-20260514-007", "haz-mh-005-foreign", "JN-WK-009", "处置 MH-005 彩条布飘挂", WorkOrderStatusEnum.IN_PROGRESS, RiskLevelEnum.HIGH, 4, None),
    ("WO-JN-20260514-008", "haz-cq-001-tree", "JN-WK-010", "处理 CQ-001 丘陵树障", WorkOrderStatusEnum.PENDING_ACCEPT, RiskLevelEnum.MEDIUM, 6, None),
    ("WO-JN-20260514-009", "haz-zq-006-foreign", "JN-WK-013", "复核 ZQ-006 大棚薄膜清除", WorkOrderStatusEnum.PENDING_REVIEW, RiskLevelEnum.HIGH, 17, WorkOrderActionTypeEnum.CLEARED),
    ("WO-JN-20260514-010", "haz-ly-004-hotspot", "JN-WK-005", "复测 LY-004 金具温升", WorkOrderStatusEnum.REOPENED, RiskLevelEnum.MEDIUM, 3, WorkOrderActionTypeEnum.MONITORING),
]

KNOWLEDGE = [
    (KnowledgeCategoryEnum.REGULATION, "济南城市通道带电异物清除安全距离要求", "主城区线路邻近道路、铁路和居民区时，带电异物清除前应核验作业半径、风速、交通隔离和绝缘工具状态。", {"hazard_type": "foreign_object", "city": "济南"}),
    (KnowledgeCategoryEnum.SOP, "鸟巢隐患处置 SOP", "鸟巢位于横担、绝缘子串或导线附近时，应先判断是否存在幼鸟、是否接近带电体及天气变化，处置后补装防鸟装置。", {"hazard_type": "bird_nest", "city": "济南"}),
    (KnowledgeCategoryEnum.SOP, "山区塔基边坡冲刷复核要点", "雨后山区塔基应检查排水沟、护坡、基础外露和裂缝情况，必要时设置临时排水和围挡。", {"hazard_type": "foundation_erosion", "terrain": "mountain"}),
    (KnowledgeCategoryEnum.HISTORY_CASE, "济南春季大风薄膜异物历史案例", "章丘和济阳农田大棚薄膜在大风季易飘挂至地线附近，应提前联动属地网格员巡查。", {"hazard_type": "foreign_object", "weather": "wind"}),
    (KnowledgeCategoryEnum.SOP, "绝缘子伞裙破损现场复核清单", "记录破损位置、长度、污秽程度、是否放电痕迹，按电压等级和运行年限决定是否纳入停电检修窗口。", {"hazard_type": "insulator_damage"}),
    (KnowledgeCategoryEnum.REGULATION, "城市绿化树障协同处置流程", "涉及市政绿化树木时，现场班组应拍照取证、标注距离并联系园林单位联合修剪。", {"hazard_type": "tree_clearance"}),
    (KnowledgeCategoryEnum.SOP, "接续金具温升复测流程", "红外测温异常应与负荷曲线、环境温度和相邻相位进行比对，必要时安排夜间复测。", {"hazard_type": "connector_hotspot"}),
    (KnowledgeCategoryEnum.INCIDENT_REVIEW, "跨铁路区段防鸟装置复盘", "北城环网线跨铁路段鸟害频发，复盘建议将防鸟刺巡检周期调整为月度。", {"hazard_type": "bird_activity"}),
    (KnowledgeCategoryEnum.SOP, "大棚薄膜异物清除 after 图要求", "闭环照片需包含异物清除位置、导线全景、安全围栏和作业人员撤离后复核图。", {"hazard_type": "foreign_object"}),
    (KnowledgeCategoryEnum.REGULATION, "500kV 南部通道山火与烟雾识别复核", "烟雾识别应结合气象、可见光、红外和属地火点信息，避免晨雾逆光误报。", {"hazard_type": "smoke_false_alarm"}),
    (KnowledgeCategoryEnum.SOP, "基础沉降传感器预警现场校核", "基础沉降预警后应复测塔身倾斜、基础裂缝、地表积水和周边施工扰动。", {"hazard_type": "foundation_settlement"}),
    (KnowledgeCategoryEnum.HISTORY_CASE, "济南东部新能源送出线路农忙季风险", "农忙季大棚、农膜、灌溉设备和扬尘会增加线路外破和污闪风险，应提升巡视频次。", {"line": "章丘新能源送出线"}),
]


async def clear_demo_data(session) -> None:
    for model in [
        GraphStateLog,
        WorkOrderFeedbackAttachment,
        WorkOrderFeedback,
        WorkOrder,
        HazardAttachment,
        HazardRecord,
        WorkerLocationLog,
        Worker,
        AssetLedger,
        TransmissionLine,
        KnowledgeBaseEntry,
    ]:
        await session.execute(delete(model))
    await session.flush()


async def seed() -> None:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    sync_demo_assets()

    async with AsyncSessionFactory() as session:
        await clear_demo_data(session)

        lines: dict[str, TransmissionLine] = {}
        towers: dict[str, AssetLedger] = {}

        for line_payload in LINE_DEFINITIONS:
            line = TransmissionLine(
                line_code=line_payload["line_code"],
                line_name=line_payload["line_name"],
                voltage_level=line_payload["voltage_level"],
                region=line_payload["region"],
                jurisdiction=line_payload["jurisdiction"],
                properties=line_payload["properties"],
            )
            session.add(line)
            await session.flush()
            lines[line.line_code] = line

            start_lng, start_lat, end_lng, end_lat = line_payload["route"]
            for index in range(line_payload["tower_count"]):
                tower_number = index + 1
                tower_code = f"{line_payload['tower_prefix']}-{tower_number:03d}"
                longitude, latitude = route_point(
                    start_lng,
                    start_lat,
                    end_lng,
                    end_lat,
                    index,
                    line_payload["tower_count"],
                )
                jurisdiction = line_payload["districts"][index % len(line_payload["districts"])]
                tower = AssetLedger(
                    line_id=line.id,
                    tower_code=tower_code,
                    tower_name=f"{line_payload['line_name']} {tower_number:03d}号塔",
                    voltage_level=line.voltage_level,
                    jurisdiction=jurisdiction,
                    geom=point(longitude, latitude),
                    properties={
                        "city": "济南市",
                        "district": jurisdiction,
                        "route_order": tower_number,
                        "terrain_type": line_payload["properties"]["terrain"],
                        "maintenance_level": "A" if tower_number % 3 == 0 else "B",
                    },
                )
                session.add(tower)
                towers[tower_code] = tower

        await session.flush()

        workers: dict[str, Worker] = {}
        for index, (code, name, team, role, specialty, status, longitude, latitude) in enumerate(WORKERS, start=1):
            worker = Worker(
                employee_code=code,
                name=name,
                team_name=team,
                role_label=role,
                specialty=specialty,
                status=status,
                current_geom=point(longitude, latitude),
                last_seen_at=now - timedelta(minutes=index * 3),
                profile={
                    "city": "济南市",
                    "avatarLabel": name[:1],
                    "shiftLabel": "白班" if index % 4 != 0 else "轮休",
                    "onTimeRate": round(0.9 + (index % 8) / 100, 2),
                    "mitigatedCountMonth": 6 + index,
                },
            )
            session.add(worker)
            await session.flush()
            session.add(
                WorkerLocationLog(
                    worker_id=worker.id,
                    geom=worker.current_geom,
                    accuracy_meters=6.0 + index % 5,
                    speed_kmh=0.0,
                    source="jinan-seed",
                    captured_at=now - timedelta(minutes=index * 3),
                )
            )
            workers[code] = worker

        await session.flush()

        hazards: dict[str, HazardRecord] = {}
        for item in HAZARDS:
            tower = towers[item["tower_code"]]
            worker = workers.get(item["worker_code"])
            longitude, latitude = (
                await session.execute(
                    select(func.ST_X(AssetLedger.geom), func.ST_Y(AssetLedger.geom)).where(
                        AssetLedger.id == tower.id
                    )
                )
            ).one()
            hazard = HazardRecord(
                tower_id=tower.id,
                reported_by_worker_id=worker.id if worker else None,
                source=item["source"],
                status=item["status"],
                title=item["title"],
                description=item["description"],
                hazard_type=item["hazard_type"],
                risk_level=item["risk_level"],
                confidence_score=item["confidence_score"],
                reported_geom=point(longitude, latitude),
                primary_image_url=item["image"],
                edge_raw_result={
                    "label": item["hazard_type"],
                    "conf": item["confidence_score"],
                    "model": "jinan-demo-detector",
                    "bbox": [128, 96, 460, 318],
                },
                weather_context={
                    "city": "济南",
                    "temp": 26,
                    "humidity": 58 + len(item["key"]) % 12,
                    "wind_scale": 4 + len(item["tower_code"]) % 4,
                    "weather_desc": "晴转多云，午后阵风增强",
                },
                fusion_context={
                    "city": "济南",
                    "risk_score": {"critical": 95, "high": 82, "medium": 61, "low": 32}[item["risk_level"].value],
                    "agent_a_summary": item["description"],
                    "dispatch_hint": "优先选择同区县最近空闲班组",
                },
                captured_at=now - timedelta(hours=item["hours_ago"]),
            )
            session.add(hazard)
            await session.flush()
            session.add(
                HazardAttachment(
                    hazard_id=hazard.id,
                    uploaded_by_worker_id=worker.id if worker else None,
                    kind=AttachmentKindEnum.HAZARD_IMAGE,
                    file_name=Path(item["image"]).name,
                    storage_url=item["image"],
                    content_type="image/jpeg",
                    file_size_bytes=268_000 + len(item["key"]) * 1000,
                    annotations={"city": "济南", "tower_code": item["tower_code"]},
                )
            )
            hazards[item["key"]] = hazard

        await session.flush()

        for code, hazard_key, worker_code, title, status, risk, hours_ago, feedback_action in WORK_ORDERS:
            hazard = hazards[hazard_key]
            worker = workers[worker_code]
            tower = await session.get(AssetLedger, hazard.tower_id)
            work_order = WorkOrder(
                work_order_code=code,
                hazard_id=hazard.id,
                assigned_worker_id=worker.id,
                title=title,
                summary=f"{title}，请按济南属地运检流程完成现场核查、处置和复拍。",
                status=status,
                final_risk_level=risk,
                location_text=f"山东济南 {tower.jurisdiction if tower else ''} {tower.tower_code if tower else ''}",
                dispatched_at=now - timedelta(hours=hours_ago),
                accepted_at=now - timedelta(hours=hours_ago - 0.4) if status != WorkOrderStatusEnum.PENDING_ACCEPT else None,
                started_at=now - timedelta(hours=hours_ago - 0.8) if status in {WorkOrderStatusEnum.IN_PROGRESS, WorkOrderStatusEnum.PENDING_REVIEW, WorkOrderStatusEnum.CLOSED, WorkOrderStatusEnum.REOPENED} else None,
                finished_at=now - timedelta(hours=hours_ago - 1.6) if status in {WorkOrderStatusEnum.PENDING_REVIEW, WorkOrderStatusEnum.CLOSED, WorkOrderStatusEnum.REOPENED} else None,
                closed_at=now - timedelta(hours=hours_ago - 2.0) if status == WorkOrderStatusEnum.CLOSED else None,
                due_at=now + timedelta(hours=6 if risk in {RiskLevelEnum.CRITICAL, RiskLevelEnum.HIGH} else 18),
                agent_reasoning={
                    "city": "济南",
                    "hazard_type": hazard.hazard_type,
                    "risk_level": risk.value,
                    "advice": "结合风速、属地距离和人员状态生成派单建议。",
                },
                dispatch_context={
                    "city": "济南",
                    "assigned_team": worker.team_name,
                    "assigned_worker_code": worker.employee_code,
                    "source": "jinan-seed",
                },
            )
            session.add(work_order)
            await session.flush()

            if feedback_action is not None:
                feedback = WorkOrderFeedback(
                    work_order_id=work_order.id,
                    submitted_by_worker_id=worker.id,
                    action_type=feedback_action,
                    remark="现场处置资料已上传，等待调度端复核。" if status != WorkOrderStatusEnum.CLOSED else "现场复核通过，已完成闭环。",
                    assistance_requested=False,
                    review_status=FeedbackReviewStatusEnum.ACCEPTED if status == WorkOrderStatusEnum.CLOSED else FeedbackReviewStatusEnum.SUBMITTED,
                    structured_payload={
                        "city": "济南",
                        "after_images": [f"/static/uploads/jinan/{code.lower()}-after.jpg"],
                        "needs_recheck": status != WorkOrderStatusEnum.CLOSED,
                    },
                )
                session.add(feedback)
                await session.flush()
                session.add(
                    WorkOrderFeedbackAttachment(
                        feedback_id=feedback.id,
                        kind=AttachmentKindEnum.AFTER_IMAGE,
                        file_name=f"{code.lower()}-after.jpg",
                        storage_url=f"/static/uploads/jinan/{code.lower()}-after.jpg",
                        content_type="image/jpeg",
                        file_size_bytes=312_000,
                        annotations={"city": "济南", "work_order_code": code},
                    )
                )

        for index, (category, title, content, metadata) in enumerate(KNOWLEDGE, start=1):
            entry = KnowledgeBaseEntry(
                category=category,
                title=title,
                content_chunk=content,
                embedding=embedding(index, settings.pgvector_dimensions),
                chunk_metadata={"city": "济南市", **metadata},
                source_uri=f"seed://jinan/knowledge/{index:02d}",
                source_version="2026-jinan-demo",
                is_active=True,
            )
            session.add(entry)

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

    print("Jinan seed data is ready.")
    for label, value in counts.items():
        print(f"{label}: {value}")


if __name__ == "__main__":
    asyncio.run(seed())
