import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:8000";

export async function GET(request: NextRequest) {
  const headers: Record<string, string> = {};
  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) headers.cookie = cookieHeader;

  try {
    const upstream = await fetch(
      `${API_BASE}/api/v1/metrics/compliance-bundle`,
      { method: "GET", headers, cache: "no-store" }
    );
    const responseHeaders = new Headers();
    const contentType = upstream.headers.get("content-type");
    const contentDisposition = upstream.headers.get("content-disposition");
    if (contentType) responseHeaders.set("Content-Type", contentType);
    if (contentDisposition) {
      responseHeaders.set("Content-Disposition", contentDisposition);
    }
    return new NextResponse(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      { detail: "API FastAPI indisponível em localhost:8000.", offline: true },
      { status: 503 }
    );
  }
}
