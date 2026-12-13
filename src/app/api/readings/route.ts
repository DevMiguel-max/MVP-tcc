import { withUser } from "@/lib/access";
import { getReadings, postReading } from "@/lib/api/readings";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return postReading(req, getDb());
}

export async function GET(req: Request) {
  return withUser(req, new URL(req.url).searchParams.get("format") === "csv" ? "operador" : "visualizador", db => getReadings(req, db));
}
