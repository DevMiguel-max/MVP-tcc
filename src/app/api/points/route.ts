import { listPointsHandler, postPoint } from "@/lib/api/points";
import { getDb } from "@/lib/db";
import { adminGuard } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return listPointsHandler(getDb());
}

export async function POST(req: Request) {
  const denied = adminGuard(req);
  if (denied) return denied;
  return postPoint(req, getDb());
}
