from __future__ import annotations

from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self.active_pc_connections: set[WebSocket] = set()
        self.worker_connections: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect_pc(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_pc_connections.add(websocket)

    async def connect_worker(self, worker_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.worker_connections[worker_id].add(websocket)

    def disconnect_pc(self, websocket: WebSocket) -> None:
        self.active_pc_connections.discard(websocket)

    def disconnect_worker(self, worker_id: str, websocket: WebSocket) -> None:
        connections = self.worker_connections.get(worker_id)
        if not connections:
            return

        connections.discard(websocket)
        if not connections:
            self.worker_connections.pop(worker_id, None)

    async def broadcast_to_pc(self, message: dict[str, Any]) -> None:
        stale_connections: list[WebSocket] = []
        for websocket in list(self.active_pc_connections):
            try:
                await websocket.send_json(message)
            except RuntimeError:
                stale_connections.append(websocket)

        for websocket in stale_connections:
            self.disconnect_pc(websocket)

    async def send_to_worker(self, worker_id: str, message: dict[str, Any]) -> None:
        stale_connections: list[WebSocket] = []
        for websocket in list(self.worker_connections.get(worker_id, set())):
            try:
                await websocket.send_json(message)
            except RuntimeError:
                stale_connections.append(websocket)

        for websocket in stale_connections:
            self.disconnect_worker(worker_id, websocket)


ws_manager = ConnectionManager()
