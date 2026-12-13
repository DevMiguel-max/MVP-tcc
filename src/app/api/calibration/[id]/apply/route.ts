import { withUser } from "@/lib/access";
import { applyCalibration } from "@/lib/api/calibration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const force = new URL(req.url).searchParams.get("force") === "1";
  return withUser(req, force ? "admin" : "operador", (db, user) => applyCalibration(db, id, Date.now(), force, user.username));
}
