import type { StationData } from "@/lib/dashboard";

export function StatusDot({ point: p, offline }: { point: StationData; offline: boolean }) {
  const status = offline ? "offline" : p.stale ? "stale" : p.recovering ? "recovering" :
    (p.provisional || p.timingIssue) && p.status === "ok" ? "provisional" : p.status;
  const labels = {
    provisional: "Estimativa", ok: "Normal", atencao: "Atenção", alerta: "Alerta", sem_dados: "Sem dados",
    recovering: "Em recuperação", stale: "Sem sinal", offline: "Sem conexão",
  };
  return <span className={"state " + status}><i />{labels[status]}</span>;
}
