from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.ws_manager import ws_manager

router = APIRouter()


@router.websocket("/ws/pc")
async def pc_websocket(websocket: WebSocket) -> None:
    await ws_manager.connect_pc(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_pc(websocket)


@router.websocket("/ws/workers/{worker_id}")
async def worker_websocket(worker_id: str, websocket: WebSocket) -> None:
    await ws_manager.connect_worker(worker_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_worker(worker_id, websocket)
