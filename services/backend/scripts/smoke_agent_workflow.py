from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

from sqlalchemy import select

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("PMSYSTEM_AGENT_MODE", "mock")

from app.db.session import AsyncSessionFactory
from app.models.hazard import HazardRecord
from app.services.agent_workflow import run_hazard_analysis


async def main() -> None:
    async with AsyncSessionFactory() as session:
        hazard = (
            await session.scalars(
                select(HazardRecord).order_by(HazardRecord.created_at.desc()).limit(1)
            )
        ).one_or_none()

    if hazard is None:
        print("No hazard found. Seed or upload a hazard first.")
        return

    state = await run_hazard_analysis(hazard.id)
    print(json.dumps(state, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    asyncio.run(main())
