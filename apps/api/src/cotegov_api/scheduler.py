"""Lightweight asyncio scheduler for governed A0 routines."""

from __future__ import annotations

import asyncio
import json
import os
from datetime import datetime, timedelta, timezone
from typing import Any

from cotegov_api import bots


def _interval_seconds() -> int:
    try:
        return max(0, int(os.getenv("ROUTINE_SCHEDULER_INTERVAL_SECONDS", "300")))
    except ValueError:
        return 300


_status: dict[str, Any] = {
    "running": False,
    "intervalSeconds": _interval_seconds(),
    "lastTickAt": "",
    "nextTickAt": "",
    "totalRuns": 0,
    "skippedByKillSwitch": 0,
    "lastSummary": "",
}
_task: asyncio.Task[None] | None = None


def get_scheduler_status() -> dict[str, Any]:
    return dict(_status)


async def _active_routines() -> list[dict[str, Any]]:
    conn = await bots._get_db()
    if conn is not None:
        try:
            rows = await conn.fetch("SELECT routines_json FROM bot_catalog_store")
            result: list[dict[str, Any]] = []
            for row in rows:
                try:
                    entries = json.loads(row["routines_json"] or "[]")
                except (TypeError, json.JSONDecodeError):
                    continue
                result.extend(item for item in entries if isinstance(item, dict) and item.get("active") is True)
            return result
        finally:
            await conn.close()
    result = []
    for entry in bots._MEMORY_CATALOG.values():
        result.extend(
            item for item in entry.get("routines", [])
            if isinstance(item, dict) and item.get("active") is True
        )
    return result


async def run_scheduler_tick() -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    kill_switch = await bots._get_kill_switch_state()
    if kill_switch.get("paused"):
        _status["skippedByKillSwitch"] += 1
        _status["lastSummary"] = "Ciclo ignorado: Kill-Switch A0 ativo."
        return {
            "executed": 0,
            "skipped": True,
            "reason": "kill_switch_a0",
            "lastTickAt": now,
            "summary": _status["lastSummary"],
        }

    routines = (await _active_routines())[:3]
    results: list[dict[str, Any]] = []
    for routine in routines:
        payload = bots.RoutineRunRequest(
            routine_id=str(routine.get("id") or routine.get("routine_id") or "routine-a0"),
            routine_name=str(routine.get("name") or routine.get("routine_name") or "Rotina A0"),
            bot_id=str(routine.get("botId") or routine.get("bot_id") or "gestao"),
            bot_name=str(routine.get("botName") or routine.get("bot_name") or "Gestão"),
            bot_role=str(routine.get("botRole") or routine.get("bot_role") or "OPERACIONAL"),
            bot_tone=str(routine.get("botTone") or routine.get("bot_tone") or "purple"),
            description=str(routine.get("description") or ""),
            schedule=str(routine.get("schedule") or ""),
        )
        results.append(await bots._execute_routine(payload, org_unit="GLOBAL"))

    _status["lastTickAt"] = now
    _status["totalRuns"] += len(results)
    _status["lastSummary"] = f"{len(results)} rotina(s) A0 executada(s)."
    return {
        "executed": len(results),
        "skipped": False,
        "lastTickAt": now,
        "summary": _status["lastSummary"],
        "results": results,
    }


async def _scheduler_loop() -> None:
    try:
        while True:
            interval = _status["intervalSeconds"]
            if interval <= 0:
                return
            _status["nextTickAt"] = (datetime.now(timezone.utc) + timedelta(seconds=interval)).isoformat()
            await asyncio.sleep(interval)
            await run_scheduler_tick()
    except asyncio.CancelledError:
        raise


async def start_scheduler() -> None:
    global _task
    _status["intervalSeconds"] = _interval_seconds()
    if _status["intervalSeconds"] <= 0:
        _status["running"] = False
        _status["nextTickAt"] = ""
        return
    if _task is None or _task.done():
        _status["running"] = True
        _task = asyncio.create_task(_scheduler_loop(), name="routine-a0-scheduler")


async def stop_scheduler() -> None:
    global _task
    task, _task = _task, None
    if task is not None:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
    _status["running"] = False
    _status["nextTickAt"] = ""
