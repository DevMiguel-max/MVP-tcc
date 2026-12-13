import { withUser } from "@/lib/access";
import { getAlerts } from "@/lib/api/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withUser(req, "visualizador", db => getAlerts(req, db));
}
