import { useMemo } from "react";
import { CAUSE_META } from "../model/analyze";
import { DYES, VB_H, VB_W, dyeAtSlot } from "../model/config";
import type { DyeLab } from "../state/useDyeLab";
import type { Cell } from "../model/types";

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(
    a[2] + (b[2] - a[2]) * k,
  )})`;
}
const WATER_BASE: [number, number, number] = [196, 228, 238];
const A_RGB = hexToRgb(DYES[0].color);
const B_RGB = hexToRgb(DYES[1].color);

function segmentColor(lab: DyeLab, cell: Cell): string {
  const f = lab.frame;
  const cA = f.vc[cell.id] > 0 ? f.w[0][cell.id] / f.vc[cell.id] : 0;
  const cB = f.vc[cell.id] > 0 ? f.w[1][cell.id] / f.vc[cell.id] : 0;
  if (lab.layer === "A") return mixRgb(WATER_BASE, A_RGB, 1 - Math.exp(-cA / 0.22));
  if (lab.layer === "B") return mixRgb(WATER_BASE, B_RGB, 1 - Math.exp(-cB / 0.22));
  if (lab.layer === "sites") return "#bfe0ea";
  // 混合：按质量主导着色，强度由总浓度决定
  const tot = f.w[0][cell.id] + f.w[1][cell.id];
  const cTot = cA + cB;
  const intensity = 1 - Math.exp(-cTot / 0.22);
  const wA = tot > 1e-9 ? f.w[0][cell.id] / tot : 0.5;
  const dyeRgb: [number, number, number] = [
    Math.round(A_RGB[0] + (B_RGB[0] - A_RGB[0]) * (1 - wA)),
    Math.round(A_RGB[1] + (B_RGB[1] - A_RGB[1]) * (1 - wA)),
    Math.round(A_RGB[2] + (B_RGB[2] - A_RGB[2]) * (1 - wA)),
  ];
  return mixRgb(WATER_BASE, dyeRgb, intensity);
}

function tangent(cells: Cell[], id: number): { dx: number; dy: number; nx: number; ny: number } {
  const c = cells[id];
  const prev = cells[Math.max(0, id - 1)];
  const next = cells[Math.min(cells.length - 1, id + 1)];
  let dx = next.sx - prev.sx;
  let dy = next.sy - prev.sy;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  let nx = -dy;
  let ny = dx;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  } // 法向指向屏幕上方一侧
  return { dx, dy, nx, ny };
}

function polyPath(points: Array<{ x: number; y: number }>): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

export function DyeMap({ lab }: { lab: DyeLab }) {
  const { run, frame, layer, portId, selectedCell, hotCells, selectedPeak } = lab;
  const cells = run.cells;
  const tribCells = cells.filter((c) => c.kind === "trib");
  const mainCells = cells.filter((c) => c.kind === "main");
  const bayCells = cells.filter((c) => c.kind === "bay");
  const attach = cells[8 + 26];
  const mouthB0 = bayCells[0]; // id 48

  const mainPath = useMemo(() => polyPath(mainCells.map((c) => ({ x: c.sx, y: c.sy }))), [mainCells]);
  const tribPath = useMemo(() => polyPath(tribCells.map((c) => ({ x: c.sx, y: c.sy }))), [tribCells]);
  const bayPath = useMemo(() => polyPath(bayCells.map((c) => ({ x: c.sx, y: c.sy }))), [bayCells]);

  const hotMap = useMemo(() => new Map(hotCells.map((h) => [h.cellId, h.score])), [hotCells]);
  const causeColor = selectedPeak ? CAUSE_META[selectedPeak.cause].color : "#dc2626";
  const flowDur = Math.max(0.7, 2.4 - frame.qBoundary / 16);

  const slotBadges = [0, 1].map((slot) => {
    const dye = dyeAtSlot(lab.order, slot);
    const t0 = run.config.injStart[slot];
    const done = frame.t >= t0;
    const c = cells[0];
    return { slot, dye, t0, done, x: c.sx + slot * 58, y: c.sy - 30 - slot * 0 };
  });

  const mouthMid = { x: (attach.sx + mouthB0.sx) / 2, y: (attach.sy + mouthB0.sy) / 2 };
  const mouthTan = tangent(cells, attach.id);

  return (
    <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="dye-map" role="img" aria-label="河网与染料分布示意图">
      <defs>
        <linearGradient id="landGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f3f7f2" />
          <stop offset="100%" stopColor="#e7efe9" />
        </linearGradient>
        <radialGradient id="bayGrad" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stopColor="#d7ecf3" />
          <stop offset="100%" stopColor="#a9d2df" />
        </radialGradient>
      </defs>

      <rect x={0} y={0} width={VB_W} height={VB_H} fill="url(#landGrad)" rx={14} />
      {/* 地形装饰等高线 */}
      <g stroke="#d3ded6" strokeWidth={1.2} fill="none" opacity={0.8}>
        <path d="M-20 120 C 180 70, 320 150, 520 110 S 860 60, 1060 120" />
        <path d="M-20 170 C 160 130, 360 200, 560 160 S 880 120, 1060 175" />
        <path d="M-20 470 C 200 430, 420 500, 640 460 S 900 430, 1060 470" />
        <path d="M-20 510 C 220 480, 440 540, 680 505 S 920 480, 1060 515" />
      </g>

      {/* 回水湾水体（先画，压在主河之下） */}
      <g>
        <path d={bayPath} fill="none" stroke="url(#bayGrad)" strokeWidth={62} strokeLinecap="round" strokeLinejoin="round" opacity={0.92} />
        <path d={bayPath} fill="none" stroke="#8fbccb" strokeWidth={2} strokeDasharray="6 5" opacity={0.7} />
        <text x={bayCells[2].sx + 34} y={bayCells[2].sy + 26} className="map-label bay-label">回水湾</text>
      </g>

      {/* 支流 */}
      <g>
        {tribCells.slice(0, -1).map((c, i) => {
          const nxt = tribCells[i + 1];
          return (
            <line
              key={`tseg-${c.id}`}
              x1={c.sx}
              y1={c.sy}
              x2={nxt.sx}
              y2={nxt.sy}
              stroke={segmentColor(lab, c)}
              strokeWidth={9 + c.width * 0.4}
              strokeLinecap="round"
            />
          );
        })}
        <path d={tribPath} fill="none" stroke="rgba(43,111,126,0.35)" strokeWidth={2} strokeDasharray="1 16" className="flow-dash" style={{ animationDuration: `${flowDur + 0.6}s` }} />
      </g>

      {/* 主河分段着色 */}
      <g>
        {mainCells.map((c, i) => {
          const nxt = mainCells[i + 1] ?? { sx: c.sx + 26, sy: c.sy + 6 };
          return (
            <line
              key={`mseg-${c.id}`}
              x1={c.sx}
              y1={c.sy}
              x2={nxt.sx}
              y2={nxt.sy}
              stroke={segmentColor(lab, c)}
              strokeWidth={15 + c.width * 0.42}
              strokeLinecap="round"
            >
              <title>{`${c.name}｜t=${frame.t.toFixed(1)}h｜水深 ${frame.depth[c.id].toFixed(2)} m｜A ${frame.w[0][c.id].toFixed(0)} g｜B ${frame.w[1][c.id].toFixed(0)} g`}</title>
            </line>
          );
        })}
        {/* 出口外延 */}
        <line x1={mainCells[39].sx} y1={mainCells[39].sy} x2={1018} y2={mainCells[39].sy + 8} stroke={segmentColor(lab, mainCells[39])} strokeWidth={31} strokeLinecap="round" />
        <path d={mainPath} fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth={2.5} strokeDasharray="1 20" className="flow-dash" style={{ animationDuration: `${flowDur}s` }} />
        {/* 流向箭头 */}
        {[4, 12, 20, 28, 36].map((j) => {
          const c = mainCells[j];
          const t = tangent(cells, c.id);
          const ax = c.sx + t.dx * 2;
          const ay = c.sy + t.dy * 2;
          const s = 7;
          const p1 = `${ax + t.dx * s},${ay + t.dy * s}`;
          const p2 = `${ax - t.dx * s * 0.6 + t.nx * s * 0.7},${ay - t.dy * s * 0.6 + t.ny * s * 0.7}`;
          const p3 = `${ax - t.dx * s * 0.6 - t.nx * s * 0.7},${ay - t.dy * s * 0.6 - t.ny * s * 0.7}`;
          return <polygon key={`arr-${j}`} points={`${p1} ${p2} ${p3}`} fill="#2b6f7e" opacity={0.5} />;
        })}
      </g>

      {/* 湾口连接段 + 挖通坝槛 */}
      <g>
        <line x1={attach.sx} y1={attach.sy} x2={mouthB0.sx} y2={mouthB0.sy} stroke={frame.bayOpen ? "#bfe0ea" : "#a9d2df"} strokeWidth={frame.bayOpen ? 12 : 7} strokeLinecap="round" />
        {!frame.bayOpen ? (
          <g transform={`translate(${mouthMid.x} ${mouthMid.y}) rotate(${(Math.atan2(mouthTan.dy, mouthTan.dx) * 180) / Math.PI})`}>
            <rect x={-5} y={-13} width={10} height={26} rx={3} fill="#b08968" stroke="#8a6547" strokeWidth={1.5} />
            <text x={0} y={-18} textAnchor="middle" className="map-label bar-label">淤塞坝槛</text>
          </g>
        ) : (
          <g transform={`translate(${mouthMid.x} ${mouthMid.y})`}>
            <circle r={13} fill="none" stroke="#7c3aed" strokeWidth={2} strokeDasharray="4 3" className="open-ring" />
            <text x={0} y={-18} textAnchor="middle" className="map-label open-label">已挖通</text>
          </g>
        )}
      </g>

      {/* 岸土吸附位占用条（每个 cell 一组堆叠条） */}
      <g>
        {cells.map((c) => {
          const sA = frame.s[0][c.id];
          const sB = frame.s[1][c.id];
          const thA = c.smax > 0 ? sA / c.smax : 0;
          const thB = c.smax > 0 ? sB / c.smax : 0;
          const thF = Math.max(0, 1 - thA - thB);
          const big = layer === "sites";
          const h = big ? 24 : 15;
          const wBar = big ? 6 : 4;
          const off = 17 + (big ? 9 : 0);
          const bx = c.sx;
          const by = c.sy - off;
          const y0 = by - h / 2;
          const hot = hotMap.has(c.id);
          return (
            <g
              key={`occ-${c.id}`}
              className="cell-hit"
              onClick={() => lab.setSelectedCell(selectedCell === c.id ? null : c.id)}
            >
              <rect x={bx - wBar / 2 - 3} y={y0 - 3} width={wBar + 6} height={h + 6} fill="transparent" />
              <rect x={bx - wBar / 2} y={y0} width={wBar} height={h * thF} fill="#dde3e0" stroke="#c4cfc9" strokeWidth={0.4} />
              <rect x={bx - wBar / 2} y={y0 + h * thF} width={wBar} height={h * thA} fill={DYES[0].color} />
              <rect x={bx - wBar / 2} y={y0 + h * (thF + thA)} width={wBar} height={h * thB} fill={DYES[1].color} />
              {hot && <circle cx={bx} cy={by} r={15} fill="none" stroke={causeColor} strokeWidth={2.5} className="hot-ring" />}
              {selectedCell === c.id && <circle cx={c.sx} cy={c.sy} r={20} fill="none" stroke="#0e7c86" strokeWidth={2} strokeDasharray="5 4" />}
              <title>{`${c.name}（${c.region}）吸附位占用：A ${(thA * 100).toFixed(1)}% / B ${(thB * 100).toFixed(1)}% / 空闲 ${(thF * 100).toFixed(1)}%`}</title>
            </g>
          );
        })}
      </g>

      {/* 投放标记 */}
      <g>
        {slotBadges.map((b) => (
          <g key={`inj-${b.slot}`} transform={`translate(${b.x} ${b.y})`} className="inj-badge">
            <rect x={-30} y={-13} width={60} height={22} rx={11} fill={b.done ? DYES[b.dye].color : "#ffffff"} stroke={DYES[b.dye].color} strokeWidth={1.8} opacity={0.96} />
            <text x={0} y={2} textAnchor="middle" fontSize={11} fontWeight={700} fill={b.done ? "#fff" : DYES[b.dye].color}>
              投{DYES[b.dye].code} {b.t0.toFixed(0)}h
            </text>
          </g>
        ))}
        <circle cx={cells[0].sx} cy={cells[0].sy} r={6} fill="#0f172a" />
      </g>

      {/* 采样口 */}
      <g>
        {run.ports.map((p) => {
          const active = p.id === portId;
          // 支流口标记放在支流末段中点，避免与汇口断面标记重叠
          const chip =
            p.id === "trib"
              ? { x: (cells[6].sx + cells[7].sx) / 2, y: (cells[6].sy + cells[7].sy) / 2 }
              : { x: p.px, y: p.py };
          return (
            <g
              key={`port-${p.id}`}
              className="port-marker"
              data-port={p.id}
              onClick={() => lab.setPortId(p.id)}
              transform={`translate(${chip.x} ${chip.y})`}
            >
              <title>{`${p.name}：${p.desc}`}</title>
              {p.id !== "trib" && <line x1={-15} y1={0} x2={15} y2={0} stroke={active ? "#0e7c86" : "#334155"} strokeWidth={active ? 3 : 2} />}
              <circle r={12.5} fill={active ? "#0e7c86" : "#ffffff"} stroke={active ? "#0b5c63" : "#334155"} strokeWidth={2.2} />
              <text y={3.5} textAnchor="middle" fontSize={10.5} fontWeight={800} fill={active ? "#fff" : "#1f2937"}>
                {p.short}
              </text>
              <circle r={15} fill="transparent" />
            </g>
          );
        })}
      </g>

      {/* 尾峰热点环（机制定位） */}
      {selectedPeak && hotCells.slice(0, 6).map((h) => {
        const c = cells[h.cellId];
        if (!c) return null;
        return <circle key={`hot-${h.cellId}`} cx={c.sx} cy={c.sy} r={17} fill="none" stroke={CAUSE_META[selectedPeak.cause].color} strokeWidth={2.5} className="hot-ring" />;
      })}

      {/* 图例角标 */}
      <g transform={`translate(14 ${VB_H - 108})`} className="map-legend">
        <rect x={0} y={0} width={244} height={94} rx={10} fill="rgba(255,255,255,0.92)" stroke="#d7e0db" />
        <circle cx={16} cy={20} r={6} fill={DYES[0].color} />
        <text x={30} y={24} fontSize={12} fill="#1f2937" fontWeight={600}>染料 A · 低亲和 K=0.35</text>
        <circle cx={16} cy={42} r={6} fill={DYES[1].color} />
        <text x={30} y={46} fontSize={12} fill="#1f2937" fontWeight={600}>染料 B · 高亲和 K=6.0</text>
        <rect x={14} y={62} width={11} height={14} rx={2} fill="#dde3e0" stroke="#c4cfc9" />
        <rect x={27} y={62} width={11} height={7} rx={1} fill={DYES[0].color} />
        <rect x={27} y={69} width={11} height={7} rx={1} fill={DYES[1].color} />
        <text x={46} y={74} fontSize={11.5} fill="#475569">岸位条：灰=空闲 橙=A 紫=B</text>
      </g>
    </svg>
  );
}
