import { queryReadings, type ReadingsQuery } from "./repo";
import type { Db, Reading } from "./types";

function cell(value: string) {
  const safe = /^[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function line(r: Reading, details: boolean) {
  return [
    cell(r.pointId), cell(r.deviceId), new Date(r.ts).toISOString(), r.raw,
    r.moisture.toFixed(2), r.tempC?.toFixed(1) ?? "",
    ...(details ? [r.deviceTs ?? "", r.receivedAt, r.timing, r.declared, r.calculated ?? "",
      r.firmwareVersion ?? "", r.serverVersion ?? "", r.integrity, Number(r.divergent)] : []),
    r.simulated ? "SIM" : "NÃO",
  ].join(",") + "\r\n";
}

// Congela o conjunto de registros sem manter uma transação aberta durante o download.
export function exportCsv(db: Db, filters: Pick<ReadingsQuery, "pointId" | "from" | "to" | "simulated">, details = false) {
  const { maxId } = db.prepare("SELECT coalesce(max(id),0) AS maxId FROM readings").get() as { maxId: number };
  const encoder = new TextEncoder();
  let before: ReadingsQuery["before"];
  const limit = 500;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("\uFEFFPonto,Dispositivo,Data/Hora (UTC),Raw,Umidade (%),Temperatura (°C)," +
        (details ? "Placa (ms),Recebimento (ms),Tempo,Declarada,Calculada,Ajuste placa,Ajuste servidor,Integridade,Divergente," : "") +
        "Simulado\r\n"));
    },
    pull(controller) {
      const rows = queryReadings(db, { ...filters, maxId, before, limit, order: "desc" });
      if (rows.length) {
        controller.enqueue(encoder.encode(rows.map(row => line(row, details)).join("")));
        before = rows[rows.length - 1];
      }
      if (rows.length < limit) controller.close();
    },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="oremetrix_' + new Date().toISOString().slice(0, 10) + '.csv"',
    "Cache-Control": "no-store",
  } });
}
