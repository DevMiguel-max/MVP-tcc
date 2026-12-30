import { withUser } from "@/lib/access";
import { listPointsHandler, postPoint } from "@/lib/api/points";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withUser(req, "visualizador", db => listPointsHandler(db, new URL(req.url).searchParams.get("source") ?? "auto"));
}

export async function POST(req: Request) {
  return withUser(req, "admin", (db, user) => postPoint(req, db, user.username));
}
