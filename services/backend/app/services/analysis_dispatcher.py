from __future__ import annotations

import asyncio
import logging
from uuid import UUID

from app.core import get_settings
from app.core.ws_manager import ws_manager
from app.db.session import AsyncSessionFactory
from app.models.enums import HazardStatusEnum
from app.models.hazard import HazardRecord
from app.services.agent_workflow import run_feedback_review, run_hazard_analysis

logger = logging.getLogger(__name__)
_active_tasks: set[asyncio.Task] = set()


def _workflow_enabled() -> bool:
    return get_settings().agent_mode.lower() not in {"disabled", "off", "manual", "none"}


async def enqueue_hazard_analysis(hazard_id: UUID) -> None:
    if not _workflow_enabled():
        logger.info("Agent workflow is disabled; skipping hazard analysis for %s", hazard_id)
        return

    async with AsyncSessionFactory() as session:
        hazard = await session.get(HazardRecord, hazard_id)
        if hazard is not None:
            hazard.status = HazardStatusEnum.ANALYZING
            await session.commit()

    await ws_manager.broadcast_to_pc(
        {
            "type": "hazard_analysis_queued",
            "payload": {"hazardId": str(hazard_id)},
        }
    )
    await run_hazard_analysis(hazard_id)


async def enqueue_feedback_review(work_order_id: UUID, feedback_id: UUID) -> None:
    if not _workflow_enabled():
        logger.info(
            "Agent workflow is disabled; skipping feedback review for work order %s",
            work_order_id,
        )
        return

    await run_feedback_review(work_order_id, feedback_id)


def schedule_hazard_analysis(hazard_id: UUID) -> None:
    _schedule_task(
        enqueue_hazard_analysis(hazard_id),
        task_name=f"hazard-analysis:{hazard_id}",
    )


def schedule_feedback_review(work_order_id: UUID, feedback_id: UUID) -> None:
    _schedule_task(
        enqueue_feedback_review(work_order_id, feedback_id),
        task_name=f"feedback-review:{work_order_id}:{feedback_id}",
    )


def _schedule_task(coro, *, task_name: str) -> None:  # noqa: ANN001
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        asyncio.run(coro)
        return

    task = loop.create_task(coro, name=task_name)
    _active_tasks.add(task)
    task.add_done_callback(_log_task_result)


def _log_task_result(task: asyncio.Task) -> None:
    _active_tasks.discard(task)
    try:
        task.result()
    except asyncio.CancelledError:
        logger.warning("Agent background task was cancelled: %s", task.get_name())
    except Exception:
        logger.exception("Agent background task failed: %s", task.get_name())
