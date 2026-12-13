import { adminGuard } from "@/lib/http";
import { getCalibrations, postCalibration } from "@/lib/api/calibration";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = adminGuard(req);
  if (denied) return denied;
  return postCalibration(req, getDb());
}

export async function GET(req: Request) {
  return getCalibrations(req, getDb());
}
