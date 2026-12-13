import { adminGuard } from "@/lib/http";
import { putPoint } from "@/lib/api/points";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = adminGuard(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  return putPoint(req, getDb(), id);
}
