import { NextRequest, NextResponse } from "next/server";

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:8000";

async function proxyAuth(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  const { path } = await context.params;
  const subPath = path && path.length > 0 ? `/${path.join("/")}` : "";
  const search = request.nextUrl.search || "";
  const targetUrl = `${API_BASE}/api/v1/auth${subPath}${search}`;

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
      redirect: "manual",
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      const bodyText = await request.text();
      if (bodyText) {
        init.body = bodyText;
      }
    }

    const upstream = await fetch(targetUrl, init);
    const location = upstream.headers.get("location");
    if (upstream.status >= 300 && upstream.status < 400 && location) {
      const redirectResponse = new NextResponse(null, {
        status: upstream.status,
        headers: { location },
      });
      const setCookie = upstream.headers.get("set-cookie");
      if (setCookie) {
        redirectResponse.headers.set("set-cookie", setCookie);
      }
      return redirectResponse;
    }

    const contentType =
      upstream.headers.get("content-type") ?? "application/json";
    const text = await upstream.text();

    const response = new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": contentType },
    });

    const setCookie = upstream.headers.get("set-cookie");
    if (setCookie) {
      response.headers.set("set-cookie", setCookie);
    }

    return response;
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
  return proxyAuth(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return proxyAuth(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return proxyAuth(request, context);
}
