import { withUser } from "@/lib/access";
import { fail, json, readJson } from "@/lib/http";
import { changeDeviceKey } from "@/lib/security";
import { getPointByDevice } from "@/lib/repo";

export function GET(req: Request) {
  return withUser(req, "admin", db => json({
    devices: db.prepare(`SELECT p.device_id AS deviceId, k.issued_at AS issuedAt FROM points p
      LEFT JOIN device_keys k ON k.device_id=p.device_id ORDER BY p.id`).all(),
    lastSimulation: (db.prepare("SELECT received_at AS at FROM readings WHERE simulated=1 ORDER BY id DESC LIMIT 1")
      .get() as { at: number } | undefined)?.at ?? null,
    backup: (db.prepare("SELECT value FROM settings WHERE key='auto_backup'").get() as { value: string } | undefined)?.value ?? null,
    events: db.prepare("SELECT at, actor, action, target FROM audit_log ORDER BY id DESC LIMIT 30").all(),
  }));
}

function change(req: Request, revoke: boolean) {
  return withUser(req, "admin", async (db, user) => {
    const body = await readJson(req);
    if (!body.ok) return body.res;
    const deviceId = (body.data as {deviceId?: unknown} | null)?.deviceId;
    if (typeof deviceId !== "string" || !getPointByDevice(db, deviceId))
      return fail(404, "dispositivo_desconhecido", "Dispositivo não cadastrado.");
    return json({ deviceId, key: changeDeviceKey(db, user.username, deviceId, revoke) });
  });
}
export function POST(req: Request) { return change(req, false); }
export function DELETE(req: Request) { return change(req, true); }
