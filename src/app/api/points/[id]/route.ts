import { withUser } from "@/lib/access";
import { putPoint } from "@/lib/api/points";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withUser(req, "admin", (db, user) => putPoint(req, db, id, user.username));
}
