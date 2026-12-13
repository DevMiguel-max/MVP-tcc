import { dashboard } from "@/lib/dashboard";
import { getDb } from "@/lib/db";
import { fail, guard, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return guard(() => {
    const params = new URL(req.url).searchParams;
    const source = params.get("source") ?? "auto";
    const minutes = Number(params.get("minutes") ?? 5);
    if (source !== "auto" && source !== "hardware" && source !== "simulated" && source !== "demo") {
      return fail(422, "parametro_invalido", "Origem desconhecida.");
    }
    if (![5, 15, 60].includes(minutes)) return fail(422, "parametro_invalido", "Intervalo inválido.");
    return json(dashboard(getDb(), source, minutes));
  });
}
