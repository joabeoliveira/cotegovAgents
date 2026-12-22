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
  const targetUrl = `${API_BASE}/api/v1/bots${subPath}${search}`;

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const cookieHeader = request.headers.get("cookie");
    if (cookieHeader) {
      headers.cookie = cookieHeader;
    }

    const init: RequestInit = {
      method: request.method,
      headers,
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

    if (contentType.includes("text/event-stream") && upstream.body) {
      return new NextResponse(upstream.body, {
        status: upstream.status,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        },
      });
    }

    const contentDisposition = upstream.headers.get("content-disposition");
    const responseHeaders: Record<string, string> = {
      "Content-Type": contentType,
    };
    if (contentDisposition) {
      responseHeaders["Content-Disposition"] = contentDisposition;
    }

    const bodyBytes = await upstream.arrayBuffer();
    return new NextResponse(bodyBytes, {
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return proxyRequest(request, context);
}

export async function PUT(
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
