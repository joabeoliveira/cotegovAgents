import { NextRequest, NextResponse } from "next/server";

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:8000";

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  const { path } = await context.params;
  const subPath = path && path.length > 0 ? `/${path.join("/")}` : "";
  const search = request.nextUrl.search || "";
  const targetUrl = `${API_BASE}/api/v1/connectors${subPath}${search}`;

  try {
    const init: RequestInit = {
      method: request.method,
      headers: {
        "Content-Type": "application/json",
      },
      cache: "no-store",
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      const bodyText = await request.text();
      if (bodyText) {
        init.body = bodyText;
      }
    }

    const upstream = await fetch(targetUrl, init);
    const contentType =
      upstream.headers.get("content-type") ?? "application/json";
    const text = await upstream.text();

    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": contentType },
    });
  } catch {
    return NextResponse.json(
      {
        detail:
          "API FastAPI indisponível em localhost:8000. Inicie o backend para validar e persistir conexões reais.",
        offline: true,
      },
      { status: 503 }
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return proxyRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return proxyRequest(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return proxyRequest(request, context);
}
