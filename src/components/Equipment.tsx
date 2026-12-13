import { memo } from "react";
import type { PointKind } from "@/lib/types";

// Desenho em perspectiva. As linhas de nível são ilustrativas, independentes das leituras.
function pile(second: boolean) {
  const levels: string[] = [];
  for (let i = 0; i < 26; i++) {
    const r = 1 - i / 27;
    const ring: string[] = [];
    for (let j = 0; j < 84; j++) {
      const a = j * Math.PI / 42;
      const f = r * (1 + .075 * Math.sin(5 * a + r * 2) + .045 * Math.cos(8 * a + r * 4));
      const x = 91 + 78 * Math.cos(a) * f + (second ? -14 : 12) * (1 - r);
      const y = 10 + 64 * r + 23 * Math.sin(a) * f + 2 * Math.sin(3 * a + r * 5);
      ring.push(x.toFixed(1) + "," + y.toFixed(1));
    }
    levels.push(ring.join(" "));
  }
  return levels;
}
const piles = [pile(false), pile(true)];

export const Equipment = memo(function Equipment({ kind, second }: { kind: PointKind; second: boolean }) {
  return (
    <svg viewBox="0 0 185 110" className="machine" aria-hidden="true" fill="none" stroke="currentColor" strokeLinejoin="round">
      <g opacity=".16" strokeWidth=".65">
        {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${-46+i*19} 99l108 -53M${29+i*19} 99l-108 -53`} />)}
      </g>
      {kind === "pilha" ? (
        <g strokeWidth=".9">
          {piles[Number(second)].map((ring, i) => <polygon key={i} points={ring} fill="var(--panel)" strokeOpacity={.4 + i * .021} />)}
        </g>
      ) : (
        <g strokeWidth="1.15">
          <path d="m9 59 134-46 31 16L40 76z" fill="var(--panel)" />
          <path d="M9 59v11l31 17 134-47V29M40 76v11M71 76v19l9-3V73M138 53v21l9-3V50M48 81v8l14 8 9-2M118 61v6l14 9 6-2M62 97V80M132 76V55M80 91l58-38M80 73l52 3" />
          {Array.from({ length: 14 }, (_, i) => <g key={i} transform={`translate(${i*9.6} ${-i*3.34})`}>
            <path d="M13 58l31 16M17 57l31 16" opacity=".65"/>
            <circle cx="45" cy="80" r="2.4" />
          </g>)}
          <path fill="var(--panel)" d="m48 52 9-11 8-1 7-9 12 4 7-9 12 5 10 3 6 6-47 17z" />
          <path d="m50 51 15-11 8 8 11-13 7 8 12-12-3 12-13 4-15 10 1-9 10 3M57 41l4 13m30-28v17" />
        </g>
      )}
    </svg>
  );
});
