import { Bell, CircleCheck, TriangleAlert, Activity, WifiOff } from "lucide-react";
import type { Dashboard } from "@/lib/dashboard";
import { fmt, time } from "./PointCard";
import { SimulatedBadge } from "./SimulatedBadge";

export function AlertBar({ data, offline }: { data: Dashboard; offline: boolean }) {
  const active = data.points.filter(p => p.open);
  const resolved = data.alerts.filter(a => a.resolvedAt !== null);
  return (
    <section className="card alerts">
      <div className="section-head">
        <h2><Bell size={18}/>Alertas recentes</h2>
        <span className={active.length ? "count danger" : "count"}>{active.length} em aberto</span>
      </div>
      <div className="log">
        {!active.length && !resolved.length &&
          <div className="blank"><CircleCheck/>Nenhum alerta registrado</div>}
        {active.map(p => {
          const stale = !p.latest || p.stale || offline;
          const Icon = stale ? WifiOff : p.recovering ? Activity : TriangleAlert;
          return <div key={p.id} className="event">
            <span className={stale || p.recovering ? "warn" : "danger"}><Icon size={17}/></span>
            <div>
              <b>{p.name} · {p.id}</b>
              <p>{p.alertKind === "preventive" ? "Preventivo · " : p.alertKind === "validated" ? "Validado pelo cálculo · " : ""}
                {stale ? "Alerta aberto, sem atualização" : p.provisional || p.timingIssue ? "Exige inspeção" : p.recovering ? "Em recuperação" : "Acima do limite"}
                {p.latest && " · " + fmt(p.latest.moisture) + "%"}</p>
              {data.source !== "hardware" && <SimulatedBadge/>}
            </div>
            {p.latest && <time>{time(p.latest.ts)}</time>}
          </div>;
        })}
        {resolved.map(a => <div className="event" key={a.id}>
          <span className="normal"><CircleCheck size={17}/></span>
          <div><b>{data.points.find(p => p.id === a.pointId)?.name} · {a.pointId}</b>
            <p>{a.kind === "preventive" ? "Preventivo · " : a.kind === "validated" ? "Validado pelo cálculo · " : ""}Resolvido em {Math.round((a.resolvedAt! - a.createdAt) / 1000)} s</p>
            {a.simulated && <SimulatedBadge/>}
          </div>
          <time title={new Date(a.resolvedAt!).toLocaleString("pt-BR")}>
            {new Date(a.resolvedAt!).toDateString() === new Date(data.now).toDateString() ? time(a.resolvedAt!) :
              new Date(a.resolvedAt!).toLocaleDateString("pt-BR")}
          </time>
        </div>)}
      </div>
    </section>
  );
}
