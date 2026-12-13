import { withUser } from "@/lib/access";
import { getCalibrations, postCalibration } from "@/lib/api/calibration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return withUser(req, "operador", (db, user) => postCalibration(req, db, Date.now(), user.username));
}

export async function GET(req: Request) {
  return withUser(req, "visualizador", db => getCalibrations(req, db));
}
