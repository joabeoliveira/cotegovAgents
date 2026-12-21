#!/usr/bin/env node
/**
 * Fast zero-dependency HTTP smoke test for Cotegov Agents (Node 20+ ESM).
 *
 * Environment variables:
 *   E2E_BASE_URL     Base URL of the Next.js web app (default: http://127.0.0.1:3000)
 *   E2E_CHECK_API    Set to "1" to also verify /api/health and /api/bots/eval-report
 *   E2E_API_URL      Direct FastAPI URL for /health check when E2E_CHECK_API=1 (default: http://127.0.0.1:8000)
 *   E2E_ALLOW_NO_DB  Set to "1" when PostgreSQL is not provisioned (accepts 200 or 503 JSON on /api/health)
 *   E2E_TIMEOUT_MS   Per-request timeout in ms (default: 10000)
 */

const BASE_URL = (process.env.E2E_BASE_URL || "http://127.0.0.1:3000").replace(
  /\/+$/,
  ""
);
const API_URL = (process.env.E2E_API_URL || "http://127.0.0.1:8000").replace(
  /\/+$/,
  ""
);
const CHECK_API = process.env.E2E_CHECK_API === "1";
const ALLOW_NO_DB = process.env.E2E_ALLOW_NO_DB === "1";
const TIMEOUT_MS = Number(process.env.E2E_TIMEOUT_MS || "10000");

const WEB_ROUTES = [
  "/",
  "/login",
  "/bots",
  "/cerebro",
  "/filas",
  "/time",
  "/configuracoes",
];

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: { Accept: "text/html,application/json" },
    });
    const text = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      elapsedMs: Date.now() - startedAt,
      text,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      elapsedMs: Date.now() - startedAt,
      text: "",
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function run() {
  const results = [];
  let failures = 0;

  console.log(`\n[smoke-http] Target web URL: ${BASE_URL}`);
  if (CHECK_API) {
    console.log(
      `[smoke-http] API checks enabled (allowNoDb=${ALLOW_NO_DB ? "yes" : "no"})`
    );
  }
  console.log("");

  // 1. Verify core Next.js routes return HTTP 200
  for (const route of WEB_ROUTES) {
    const url = `${BASE_URL}${route}`;
    const res = await fetchWithTimeout(url);
    const passed = res.status === 200 && res.text.length > 0;
    if (!passed) failures += 1;

    results.push({
      label: `GET ${route}`,
      status: res.status,
      elapsedMs: res.elapsedMs,
      passed,
      detail: res.error || (passed ? "OK" : `Expected HTTP 200, got ${res.status}`),
    });
  }

  // 2. Optional full-stack API checks
  if (CHECK_API) {
    // Direct FastAPI liveness check when no DB is provisioned
    if (ALLOW_NO_DB) {
      const apiHealthUrl = `${API_URL}/health`;
      const apiHealth = await fetchWithTimeout(apiHealthUrl);
      const passed = apiHealth.status === 200;
      if (!passed) failures += 1;

      results.push({
        label: `GET ${apiHealthUrl}`,
        status: apiHealth.status,
        elapsedMs: apiHealth.elapsedMs,
        passed,
        detail:
          apiHealth.error ||
          (passed ? "FastAPI liveness OK" : `Expected HTTP 200, got ${apiHealth.status}`),
      });
    }

    // Next.js /api/health proxy check
    const healthUrl = `${BASE_URL}/api/health`;
    const healthRes = await fetchWithTimeout(healthUrl);
    let healthJson = null;
    try {
      healthJson = JSON.parse(healthRes.text);
    } catch {
      healthJson = null;
    }

    const healthPassed = ALLOW_NO_DB
      ? (healthRes.status === 200 || healthRes.status === 503) &&
        healthJson !== null &&
        typeof healthJson.status === "string"
      : healthRes.status === 200 && healthJson?.status === "ready";

    if (!healthPassed) failures += 1;
    results.push({
      label: "GET /api/health",
      status: healthRes.status,
      elapsedMs: healthRes.elapsedMs,
      passed: healthPassed,
      detail:
        healthRes.error ||
        (healthPassed
          ? `status=${healthJson?.status}`
          : `Unexpected /api/health response (HTTP ${healthRes.status})`),
    });

    // Next.js -> FastAPI /api/bots/eval-report governance suite check
    const evalUrl = `${BASE_URL}/api/bots/eval-report`;
    const evalRes = await fetchWithTimeout(evalUrl);
    let evalJson = null;
    try {
      evalJson = JSON.parse(evalRes.text);
    } catch {
      evalJson = null;
    }

    const evalPassed =
      evalRes.status === 200 &&
      evalJson !== null &&
      typeof evalJson.totalCases === "number" &&
      evalJson.totalCases > 0;

    if (!evalPassed) failures += 1;
    results.push({
      label: "GET /api/bots/eval-report",
      status: evalRes.status,
      elapsedMs: evalRes.elapsedMs,
      passed: evalPassed,
      detail:
        evalRes.error ||
        (evalPassed
          ? `passed=${evalJson.passedCases}/${evalJson.totalCases}`
          : `Expected HTTP 200 JSON eval report, got HTTP ${evalRes.status}`),
    });
  }

  // Print summary table
  for (const r of results) {
    const icon = r.passed ? "PASS" : "FAIL";
    console.log(
      `  [${icon}] ${r.label.padEnd(28)} HTTP ${String(r.status).padEnd(3)} (${r.elapsedMs}ms) — ${r.detail}`
    );
  }

  const total = results.length;
  const passedCount = total - failures;
  console.log(`\n[smoke-http] Summary: ${passedCount}/${total} checks passed.`);

  if (failures > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error("[smoke-http] Unhandled error:", err);
  process.exitCode = 1;
});
