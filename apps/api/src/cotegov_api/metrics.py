from __future__ import annotations

import math
import threading
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter
from fastapi.responses import PlainTextResponse, Response

router = APIRouter(prefix="/api/v1/metrics", tags=["metrics"])


class MetricsCollector:
    """Thread-safe in-memory HTTP metrics collector with a 500-sample latency ring buffer."""

    def __init__(self, latency_window: int = 500) -> None:
        self._lock = threading.Lock()
        self._started_at_label = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")
        self._started_monotonic = time.monotonic()
        self._total_requests = 0
        self._total_duration_ms = 0.0
        self._max_duration_ms = 0.0
        self._status_counts: dict[str, int] = {"2xx": 0, "4xx": 0, "5xx": 0}
        self._latencies: deque[float] = deque(maxlen=latency_window)
        self._routes: dict[str, dict[str, Any]] = {}
        self._ai_usage: dict[tuple[str, str], dict[str, int]] = {}
        self._today_ai_calls: dict[str, int] = {}

    def record_ai_usage(
        self, provider: str, model: str, bot_id: str, prompt_chars: int, response_chars: int
    ) -> None:
        """Record one AI call using character counts so no prompt text is retained."""
        provider_key = str(provider or "Modo local").strip() or "Modo local"
        bot_key = str(bot_id or "Agente desconhecido").strip() or "Agente desconhecido"
        prompt_size = max(0, int(prompt_chars))
        response_size = max(0, int(response_chars))
        with self._lock:
            row = self._ai_usage.setdefault((provider_key, bot_key), {
                "calls": 0, "promptChars": 0, "responseChars": 0,
                "promptTokensEstimated": 0, "responseTokensEstimated": 0,
                "tokensEstimated": 0,
            })
            row["calls"] += 1
            day = datetime.now(timezone.utc).date().isoformat()
            self._today_ai_calls[day] = self._today_ai_calls.get(day, 0) + 1
            row["promptChars"] += prompt_size
            row["responseChars"] += response_size
            row["promptTokensEstimated"] += math.ceil(prompt_size / 4)
            row["responseTokensEstimated"] += math.ceil(response_size / 4)
            row["tokensEstimated"] += math.ceil((prompt_size + response_size) / 4)

    def record(
        self,
        *,
        method: str,
        path: str,
        status_code: int,
        duration_ms: float,
    ) -> None:
        safe_duration = max(0.0, float(duration_ms))
        route_key = f"{method.upper()} {path}"

        with self._lock:
            self._total_requests += 1
            self._total_duration_ms += safe_duration
            if safe_duration > self._max_duration_ms:
                self._max_duration_ms = safe_duration
            self._latencies.append(safe_duration)

            if 200 <= status_code < 300:
                self._status_counts["2xx"] += 1
            elif 400 <= status_code < 500:
                self._status_counts["4xx"] += 1
            elif status_code >= 500:
                self._status_counts["5xx"] += 1

            route_stats = self._routes.get(route_key)
            if route_stats is None:
                route_stats = {"count": 0, "total_ms": 0.0, "errors": 0}
                self._routes[route_key] = route_stats

            route_stats["count"] += 1
            route_stats["total_ms"] += safe_duration
            if status_code >= 400:
                route_stats["errors"] += 1

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            uptime_seconds = int(max(0.0, time.monotonic() - self._started_monotonic))
            total = self._total_requests
            avg_ms = round(self._total_duration_ms / total, 1) if total > 0 else 0.0
            max_ms = round(self._max_duration_ms, 1) if total > 0 else 0.0

            if self._latencies:
                sorted_lat = sorted(self._latencies)
                p95_index = min(
                    len(sorted_lat) - 1,
                    max(0, math.ceil(0.95 * len(sorted_lat)) - 1),
                )
                p95_ms = round(sorted_lat[p95_index], 1)
            else:
                p95_ms = 0.0

            ranked_routes = sorted(
                self._routes.items(),
                key=lambda item: (-item[1]["count"], item[0]),
            )[:10]
            top_routes = [
                {
                    "route": route,
                    "count": stats["count"],
                    "avgMs": round(stats["total_ms"] / stats["count"], 1),
                    "errors": stats["errors"],
                }
                for route, stats in ranked_routes
            ]

            return {
                "started_at": self._started_at_label,
                "startedAt": self._started_at_label,
                "uptimeSeconds": uptime_seconds,
                "totalRequests": total,
                "statusCounts": dict(self._status_counts),
                "latencyMs": {
                    "avg": avg_ms,
                    "p95": p95_ms,
                    "max": max_ms,
                },
                "topRoutes": top_routes,
                "prometheusEndpoint": "/api/v1/metrics/prometheus",
                "ai_usage": _build_ai_usage([
                    {"provider": provider, "botId": bot_id, **stats}
                    for (provider, bot_id), stats in self._ai_usage.items()
                ]),
            }

    def render_prometheus(self) -> str:
        snap = self.snapshot()
        lines = [
            "# HELP cotegov_http_requests_total Total HTTP requests handled by the API.",
            "# TYPE cotegov_http_requests_total counter",
            f"cotegov_http_requests_total {snap['totalRequests']}",
            "# HELP cotegov_http_requests_status_total HTTP requests grouped by status class.",
            "# TYPE cotegov_http_requests_status_total counter",
            f'cotegov_http_requests_status_total{{class="2xx"}} {snap["statusCounts"]["2xx"]}',
            f'cotegov_http_requests_status_total{{class="4xx"}} {snap["statusCounts"]["4xx"]}',
            f'cotegov_http_requests_status_total{{class="5xx"}} {snap["statusCounts"]["5xx"]}',
            "# HELP cotegov_http_request_duration_ms_avg Average HTTP request latency in milliseconds.",
            "# TYPE cotegov_http_request_duration_ms_avg gauge",
            f"cotegov_http_request_duration_ms_avg {snap['latencyMs']['avg']}",
            "# HELP cotegov_http_request_duration_ms_p95 95th percentile HTTP request latency in milliseconds.",
            "# TYPE cotegov_http_request_duration_ms_p95 gauge",
            f"cotegov_http_request_duration_ms_p95 {snap['latencyMs']['p95']}",
            "# HELP cotegov_uptime_seconds API process uptime in seconds.",
            "# TYPE cotegov_uptime_seconds gauge",
            f"cotegov_uptime_seconds {snap['uptimeSeconds']}",
        ]
        return "\n".join(lines) + "\n"


metrics_collector = MetricsCollector()


def _get_ai_usage_rows() -> list[tuple[tuple[str, str], dict[str, int]]]:
    with metrics_collector._lock:
        return [((provider, bot_id), dict(stats)) for (provider, bot_id), stats in metrics_collector._ai_usage.items()]


def _build_ai_usage(rows: Any) -> dict[str, Any]:
    providers: dict[str, dict[str, int]] = {}
    agents: dict[str, dict[str, int]] = {}
    for source in rows:
        for key, target in (("provider", providers), ("botId", agents)):
            name = source.get(key, "")
            row = target.setdefault(name, {"calls": 0, "promptChars": 0, "responseChars": 0,
                "promptTokensEstimated": 0, "responseTokensEstimated": 0, "tokensEstimated": 0})
            for field in ("calls", "promptChars", "responseChars", "promptTokensEstimated", "responseTokensEstimated", "tokensEstimated"):
                row[field] += source.get(field, 0)
    all_rows = list(rows)
    totals = {"calls": sum(row.get("calls", 0) for row in all_rows),
        "promptChars": sum(row.get("promptChars", 0) for row in all_rows),
        "responseChars": sum(row.get("responseChars", 0) for row in all_rows)}
    prompt_tokens = sum(row.get("promptTokensEstimated", 0) for row in all_rows)
    response_tokens = sum(row.get("responseTokensEstimated", 0) for row in all_rows)
    total_tokens = sum(row.get("tokensEstimated", math.ceil((row.get("promptChars", 0) + row.get("responseChars", 0)) / 4)) for row in all_rows)
    return {"totals": {**totals, "promptTokensEstimated": prompt_tokens,
        "responseTokensEstimated": response_tokens, "tokensEstimated": total_tokens},
        "byProvider": sorted([{"provider": k, **v} for k, v in providers.items()], key=lambda x: (-x["calls"], x["provider"])),
        "byAgent": sorted([{"botId": k, **v} for k, v in agents.items()], key=lambda x: (-x["calls"], x["botId"]))}


@router.get("")
async def get_metrics_json() -> dict[str, Any]:
    return metrics_collector.snapshot()


@router.get("/prometheus", response_class=PlainTextResponse)
async def get_metrics_prometheus() -> PlainTextResponse:
    return PlainTextResponse(
        content=metrics_collector.render_prometheus(),
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )


@router.get("/governance")
async def get_governance_metrics() -> dict[str, Any]:
    from cotegov_api import bots
    from cotegov_api.ai_provider import list_ai_provider_vault
    from cotegov_api.config import get_settings

    storage = "memory"
    drafts: list[dict[str, Any]]
    events: list[dict[str, Any]]
    conn = await bots._get_db()
    if conn is not None:
        try:
            draft_rows = await conn.fetch(
                "SELECT bot_name, bot_id, title, body, status, org_unit FROM review_drafts"
            )
            event_rows = await conn.fetch(
                "SELECT category, summary FROM audit_events"
            )
            drafts = [dict(row) for row in draft_rows]
            events = [dict(row) for row in event_rows]
            storage = "postgres"
        except Exception:
            drafts = list(bots._MEMORY_DRAFTS.values())
            events = list(bots._MEMORY_AUDIT)
        finally:
            await conn.close()
    else:
        drafts = list(bots._MEMORY_DRAFTS.values())
        events = list(bots._MEMORY_AUDIT)

    ai_rows = [
        {"provider": provider, "botId": bot_id, **stats}
        for (provider, bot_id), stats in _get_ai_usage_rows()
    ]
    # Older persisted drafts have generated text but no provider or prompt metadata.
    # Keep them visible as a clearly labelled estimate after API restarts.
    historical: dict[str, dict[str, int]] = {}
    for draft in drafts:
        bot = str(draft.get("bot_id") or draft.get("botId") or draft.get("bot_name") or draft.get("botName") or "Agente desconhecido")
        chars = len(str(draft.get("title") or "")) + len(str(draft.get("body") or ""))
        row = historical.setdefault(bot, {"calls": 0, "promptChars": 0, "responseChars": 0,
            "promptTokensEstimated": 0, "responseTokensEstimated": 0})
        row.setdefault("tokensEstimated", 0)
        row["calls"] += 1
        row["responseChars"] += chars
        row["responseTokensEstimated"] += math.ceil(chars / 4)
        row["tokensEstimated"] += math.ceil(chars / 4)
    for bot_id, stats in historical.items():
        ai_rows.append({"provider": "Histórico (provedor não identificado)", "botId": bot_id, **stats})
    ai_usage = _build_ai_usage(ai_rows)
    vault = await list_ai_provider_vault()
    kill_switch = await bots._get_kill_switch_state()
    today = datetime.now(timezone.utc).date().isoformat()
    with metrics_collector._lock:
        today_ai_calls = metrics_collector._today_ai_calls.get(today, 0)

    statuses = {name: 0 for name in ("pendente", "aprovado", "ajuste", "descartado")}
    units: dict[str, dict[str, Any]] = {}
    bot_counts: dict[str, dict[str, Any]] = {}
    for draft in drafts:
        status = str(draft.get("status", "pendente")).lower()
        if status not in statuses:
            status = "pendente"
        statuses[status] += 1
        unit = str(draft.get("org_unit") or draft.get("orgUnit") or "GLOBAL")
        unit_row = units.setdefault(unit, {"unit": unit, "drafts": 0, "approved": 0, "pending": 0})
        unit_row["drafts"] += 1
        unit_row["approved"] += status == "aprovado"
        unit_row["pending"] += status == "pendente"
        bot = str(draft.get("bot_name") or draft.get("botName") or "Desconhecido")
        bot_row = bot_counts.setdefault(bot, {"botName": bot, "drafts": 0, "approved": 0})
        bot_row["drafts"] += 1
        bot_row["approved"] += status == "aprovado"

    categories = [str(event.get("category", "")).casefold() for event in events]
    summaries = [str(event.get("summary", "")).casefold() for event in events]
    reviewed = statuses["aprovado"] + statuses["ajuste"] + statuses["descartado"]
    total = len(drafts)
    return {
        "generatedAt": datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC"),
        "storage": storage,
        "environment_health": {
            "database_connected": storage == "postgres",
            "encryption_configured": bool(
                get_settings().connector_secret_key.strip()
                or get_settings().environment == "development"
            ),
            "ai_vault_count": len(vault.get("providers", [])),
            "ai_paused": bool(kill_switch.get("paused", False)),
            "today_ai_calls": today_ai_calls,
        },
        "drafts": {"total": total, **statuses, "humanReviewRate": round(reviewed / total * 100, 1) if total else 0.0},
        "governance": {
            "totalAuditEvents": len(events),
            "a0Blocks": sum("governança a0" in category for category in categories),
            "publicLookups": sum("consulta pública" in category for category in categories),
            "routineRuns": sum("rotina" in summary for summary in summaries),
            "humanReviews": sum("revisão humana" in category for category in categories),
        },
        "byUnit": sorted(units.values(), key=lambda row: row["unit"]) or [{"unit": "GLOBAL", "drafts": 0, "approved": 0, "pending": 0}],
        "byBot": sorted(bot_counts.values(), key=lambda row: row["botName"]) or [{"botName": "Pregoeiro", "drafts": 0, "approved": 0}],
        "ai_usage": ai_usage,
    }


@router.get("/compliance-bundle")
async def get_compliance_bundle() -> Response:
    from cotegov_api.compliance_bundle import build_compliance_bundle_zip

    zip_bytes = await build_compliance_bundle_zip()
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="cotegov-pacote-auditoria-a0.zip"'
        },
    )
