import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartNoAxesCombined, ChartSpline } from "lucide-react";
import type { Dashboard } from "@/lib/dashboard";
import { seriesColor, fmt, time } from "./PointCard";
import { SimulatedBadge } from "./SimulatedBadge";

interface Props {
  data: Dashboard;
  minutes: number;
  onMinutes: (minutes: number) => void;
  selected: string;
  select: (id: string) => void;
}

export function MoistureChart({ data, selected, select, minutes, onMinutes }: Props) {
  const points = data.points.map((p, i) => ({ ...p, color: seriesColor(i) }));
  const label = (point: typeof points[number]) => points.some(other => other.id !== point.id && other.name === point.name)
    ? point.name + " · " + point.id : point.name;
  const visible = points.filter(p => !selected || p.id === selected);
  const limits = [...new Set(visible.map(p => p.limit))];
  const values = visible.flatMap(p => p.series.map(r => r.moisture)).concat(limits);
  const hasData = visible.some(p => p.series.length);
  const min = Math.floor(Math.min(...values) - .3);
  const max = Math.ceil(Math.max(...values) + .3);
  const first = Math.min(...visible.map(p => p.series[0]?.ts ?? data.now));
  const start = Math.max(data.from, Math.min(first, data.now - 30000));
  const end = Math.max(data.now, ...visible.map(p => p.series.at(-1)?.ts ?? 0));
  const ticks = Array.from({ length: 6 }, (_, i) => start + i * (end - start) / 5);
  const rows = new Map<number, Record<string, number>>();
  for (const p of visible) {
    for (const r of p.series) {
      const row = rows.get(r.ts) ?? { ts: r.ts };
      row[p.id] = r.moisture;
      rows.set(r.ts, row);
    }
  }

  return (
    <section className="card trend">
      <div className="section-head">
        <h2><ChartSpline size={19}/>Evolução da umidade</h2>
        <div className="switches" aria-label="Intervalo do gráfico">
          {[5,15,60].map(n => <button key={n} aria-pressed={minutes === n} onClick={() => onMinutes(n)}>
            {n === 60 ? "1 h" : n + " min"}
          </button>)}
        </div>
      </div>
      <div className="legend">
        {points.map(p => <button key={p.id} onClick={() => select(p.id)} aria-pressed={selected === p.id}
          className={selected && selected !== p.id ? "dimmed" : ""}>
          <i style={{ background: p.color }}/>{label(p)}
        </button>)}
        <span><i/>Limite {limits.length === 1 ? fmt(limits[0],1) + "%" : "por ponto"}</span>
        {data.source !== "hardware" && <SimulatedBadge/>}
      </div>
      <div className="plot">
        {!hasData ? <div className="blank"><ChartNoAxesCombined/>Sem leituras neste intervalo</div> :
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={Array.from(rows.values()).sort((a,b) => a.ts - b.ts)} margin={{ top: 8, right: 27, left: 0, bottom: 2 }}>
              <CartesianGrid vertical={false} stroke="#29333e" strokeDasharray="4 5"/>
              <XAxis dataKey="ts" type="number" ticks={ticks} domain={[start, end]} tickFormatter={time}
                tickMargin={11} minTickGap={15} axisLine={false} tickLine={false}/>
              <YAxis domain={[min, max]} tickFormatter={v => fmt(v, Number.isInteger(v) ? 0 : 1) + "%"} axisLine={false} tickLine={false} width={43}/>
              <Tooltip labelFormatter={v => time(Number(v))} formatter={v => fmt(Number(v)) + "%"}
                contentStyle={{ background: "#101920", border: "1px solid #35404c", borderRadius: 8, color: "white" }}/>
              {limits.map(y => <ReferenceLine key={y} y={y} stroke="#fb927f" strokeDasharray="6 5"
                label={limits.length > 1 ? { value: visible.filter(p => p.limit === y).map(p => p.id).join(", "), fill: "#fb927f", position: "insideTopRight" } : undefined}/>)}
              {visible.map(p => <Line key={p.id} dataKey={p.id} name={label(p)} type="linear" stroke={p.color}
                connectNulls strokeWidth={2} isAnimationActive={false} dot={p.series.length === 1} activeDot={{ r: 4 }}/>)}
            </LineChart>
          </ResponsiveContainer>}
      </div>
    </section>
  );
}
