export const dynamic = "force-dynamic";

export async function GET() {
  const apiUrl = process.env.COTEGOV_API_URL ?? "http://localhost:8000";

  try {
    const response = await fetch(new URL("/ready", apiUrl), {
      cache: "no-store",
    });

    return Response.json(
      { status: response.ok ? "ready" : "unavailable" },
      { status: response.ok ? 200 : 503 },
    );
  } catch (error) {
    console.error("Unable to reach the Cotegov Agents API", error);
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
