import { integrityLabel, risk } from "@/lib/integrity";
import type { CSSProperties } from "react";
import { Thermometer, Clock3 } from "lucide-react";
import type { StationData } from "@/lib/dashboard";
import { StatusDot } from "./StatusDot";
import { Equipment } from "./Equipment";
import { SimulatedBadge } from "./SimulatedBadge";

const colors = ["#4ee4bc", "#65b6ff", "#c2a0ff", "#ffbf69", "#ff8fab", "#b6df68"];
export const seriesColor = (i: number) => colors[i] ?? `hsl(${Math.round(i * 137.508) % 360} 75% 70%)`;
export const fmt = (value: number, digits = 2) =>
  value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const time = (ts: number) => new Date(ts).toLocaleTimeString("pt-BR");

export function PointCard({ point: p, index, offline, selected, select }: {
  point: StationData; index: number; offline: boolean; selected: boolean; select: () => void;
}) {
  const r = p.latest;
  const margin = r ? p.limit - risk(r) : null;
  const old = offline || p.stale;
  return (
    <button className="card station" aria-pressed={selected} onClick={select}
      style={{ "--series": seriesColor(index) } as CSSProperties}
      title={selected ? "Mostrar todos os pontos no gráfico" : "Isolar este ponto no gráfico"}>
      <span className="station-title">
        <b>{p.name}</b><span className="station-id">{p.id}</span><StatusDot point={p} offline={offline}/>
      </span>
      <span className="instrument">
        <span className="measurement">
          <span className="metric-label">{old && r ? "Última umidade" : "Umidade"}</span>
          <strong className={old ? "muted" : ""}>{r ? fmt(r.moisture) : "—"}<small>%</small></strong>
          <span className="metric-label"><Thermometer size={14}/>{r?.tempC != null ? fmt(r.tempC,1) : "—"} °C</span>
        </span>
        <Equipment kind={p.kind} second={p.id === "P-03"}/>
      </span>
      <span className="figures">
        <span>Limite <b>{fmt(p.limit,1)}%</b></span>
        <span>{r?.divergent ? "Margem de risco" : "Margem"} <b className={margin !== null && margin < 0 ? "danger" : ""}>
          {margin === null ? "—" : (margin > 0 ? "+" : "") + fmt(margin) + " pp"}
        </b></span>
      </span>
      {r && !r.simulated && p.provisional && <span className="block text-amber-300 text-xs mt-2">Estimativa · {r.integrity && r.integrity !== "verified" ? integrityLabel[r.integrity] : "Ajuste alterado"}
        {r.divergent && r.declared !== undefined && " · placa " + fmt(r.declared) + "% · confira a divergência"}
        {risk(r) > p.limit && " · risco acima do limite"}</span>}
      {p.timingIssue && <span className="block text-amber-300 text-xs mt-2">
        {p.timingIssue === "clock" ? "Confira o relógio" : p.timingIssue === "backlog" ? "Amostra atrasada" : "Hora repetida ou fora de ordem"}
        {" · somente no histórico"}
      </span>}
      <span className="station-foot">
        <Clock3 size={13}/>{r ? old ? new Date(r.ts).toLocaleString("pt-BR") : time(r.ts) : "Aguardando leitura"}
        {r?.simulated && <SimulatedBadge/>}
      </span>
    </button>
  );
}
