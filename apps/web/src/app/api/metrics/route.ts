import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:8000";

export async function GET(request: NextRequest) {
  const targetUrl = `${API_BASE}/api/v1/metrics`;

  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    const cookieHeader = request.headers.get("cookie");
    if (cookieHeader) {
      headers.cookie = cookieHeader;
    }

    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    const contentType =
      upstream.headers.get("content-type") ?? "application/json";
    const text = await upstream.text();

    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": contentType },
    });
  } catch {
    return NextResponse.json(
      { detail: "API FastAPI indisponível em localhost:8000.", offline: true },
      { status: 503 }
    );
  }
}
