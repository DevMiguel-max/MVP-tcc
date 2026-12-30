import { applyLinear } from "./calibration";
import { ADC_MAX } from "./defaults";
import type { Point, Reading, Integrity } from "./types";

type Payload = Pick<Reading, "raw" | "moisture" | "simulated" | "ts"> & { calibrationVersion?: number };

export function assess(point: Point, sample: Payload) {
  const declared = sample.moisture;
  const firmwareVersion = sample.calibrationVersion ?? null;
  const serverVersion = sample.simulated ? null : point.calibratedAt;
  const valid = serverVersion !== null && point.a < 0 && point.r2 !== null && point.r2 >= 0.95;
  const y = valid ? applyLinear(point.a, point.b, sample.raw) : null;
  const calculated = y === null ? null : Math.max(0, Math.min(100, y));
  const divergent = calculated !== null && (Math.abs(declared - calculated) > 0.05 ||
    (declared > point.limit) !== (calculated > point.limit));
  const integrity: Integrity = sample.simulated ? "simulated"
    : y === null || serverVersion === null ? "uncalibrated"
    : sample.raw === 0 || sample.raw === ADC_MAX || y < 0 || y > 100 ? "extreme"
    : firmwareVersion !== serverVersion || sample.ts < serverVersion ? "version"
    : divergent ? "divergent" : "verified";
  return { declared, calculated, firmwareVersion, serverVersion, integrity, divergent,
    moisture: calculated ?? declared };
}

export function verifiedFor(r: Pick<Reading, "simulated"> & Partial<Reading>, point: Pick<Point, "calibratedAt">) {
  return r.simulated || (r.integrity === "verified" && r.serverVersion === point.calibratedAt);
}

// Uma divergência em qualquer direção requer inspeção, inclusive perto do limiar.
export function risk(r: Pick<Reading, "moisture"> & Partial<Reading>) {
  return Math.max(r.moisture, r.declared ?? r.moisture);
}

export const integrityLabel: Record<Integrity, string> = {
  verified: "Coerente", simulated: "Simulada", uncalibrated: "Sem ajuste válido",
  version: "Verificar versão", divergent: "Divergente", extreme: "Extremo", legacy: "Legado",
};
