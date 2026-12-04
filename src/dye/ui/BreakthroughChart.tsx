import { useMemo, useRef, useState } from "react";
import { CAUSE_META } from "../model/analyze";
import { DYES } from "../model/config";
import type { DyeLab } from "../state/useDyeLab";
import type { Peak } from "../model/types";

const VW = 960;
const VH = 340;
const ML = 60;
const MR = 18;
const MT = 16;
const MB = 42;
const PW = VW - ML - MR;
const PH = VH - MT - MB;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

export function BreakthroughChart({ lab }: { lab: DyeLab }) {
  const { run, otherRun, portId, metric, visible, cursor, frame, win, frameCount } = lab;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverK, setHoverK] = useState<number | null>(null);
  const [brush, setBrush] = useState<{ x0: number; x1: number } | null>(null);
  const dragRef = useRef<{ startSvgX: number; moved: boolean } | null>(null);

  const pi = run.ports.findIndex((p) => p.id === portId);
  const opi = otherRun.ports.findIndex((p) => p.id === portId);
  const T = run.config.T;

  const series = useMemo(() => {
    const pick = (r: typeof run, pidx: number, d: 0 | 1): number[] =>
      r.frames.map((f) => {
        if (metric === "flux") return f.portFlux[pidx][d];
        const qh = f.portQ[pidx] * 3600;
        return qh > 1e-9 ? f.portFlux[pidx][d] / qh : 0;
      });
    return {
      A: pick(run, pi, 0),
      B: pick(run, pi, 1),
      oA: lab.overlayOther ? pick(otherRun, opi, 0) : null,
      oB: lab.overlayOther ? pick(otherRun, opi, 1) : null,
    };
  }, [run, otherRun, pi, opi, metric, lab.overlayOther]);

  const yMax = useMemo(() => {
    let m = 0;
    (["A", "B", "oA", "oB"] as const).forEach((k) => {
      const s = series[k];
      if (s) for (const v of s) if (v > m) m = v;
    });
    for (const p of lab.portPeaks) {
      const k = p.k;
      const v = metric === "flux" ? p.flux : p.conc;
      if (v > m) m = v;
    }
    return niceMax(m * 1.12 || 1);
  }, [series, lab.portPeaks, metric]);

  const x = (t: number) => ML + (t / T) * PW;
  const y = (v: number) => MT + PH - (Math.max(0, v) / yMax) * PH;
  const kToT = (k: number) => run.frames[Math.min(frameCount - 1, Math.max(0, k))].t;

  const pathFor = (ys: number[]) =>
    ys.map((v, k) => `${k === 0 ? "M" : "L"}${x(kToT(k)).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const areaFor = (ys: number[]) =>
    `${pathFor(ys)} L${x(T).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;

  const svgXToT = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * VW;
    return Math.max(0, Math.min(T, ((sx - ML) / PW) * T));
  };

  const onPointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const t = svgXToT(e.clientX);
    dragRef.current = { startSvgX: e.clientX, moved: false };
    setBrush({ x0: t, x1: t });
  };
  const onPointerMove = (e: React.PointerEvent<SVGRectElement>) => {
    const t = svgXToT(e.clientX);
    const k = Math.round(t / run.config.frameDt);
    setHoverK(Math.max(0, Math.min(frameCount - 1, k)));
    if (dragRef.current) {
      if (Math.abs(e.clientX - dragRef.current.startSvgX) > 6) dragRef.current.moved = true;
      setBrush((b) => (b ? { ...b, x1: t } : { x0: t, x1: t }));
    }
  };
  const onPointerUp = () => {
    const d = dragRef.current;
    if (brush && d?.moved) {
      const t0 = Math.min(brush.x0, brush.x1);
      const t1 = Math.max(brush.x0, brush.x1);
      if (t1 - t0 >= 0.8) lab.setWin([Number(t0.toFixed(2)), Number(t1.toFixed(2))]);
    } else if (brush) {
      lab.seekTime((brush.x0 + brush.x1) / 2);
    }
    dragRef.current = null;
    setBrush(null);
  };
  const onPointerLeave = () => {
    setHoverK(null);
    if (!dragRef.current) setBrush(null);
  };

  const hover = hoverK !== null ? run.frames[hoverK] : null;
  const cursorT = frame.t;
  const yTicks = 5;
  const xTicks = Array.from({ length: 9 }, (_, i) => i * 12);

  const markerY = (p: Peak) => {
    const ys = p.dye === 0 ? series.A : series.B;
    return y(ys[p.k] ?? 0);
  };

  return (
    <div className="chart-wrap">
      <div className="chart-toolbar">
        <div className="seg">
          <button className={metric === "conc" ? "active" : ""} onClick={() => lab.setMetric("conc")}>
            浓度 mg/L
          </button>
          <button className={metric === "flux" ? "active" : ""} onClick={() => lab.setMetric("flux")}>
            通量 g/h
          </button>
        </div>
        <div className="dye-toggles">
          {([0, 1] as const).map((d) => (
            <button
              key={d}
              className={`dye-chip ${lab.visible[d] ? "on" : "off"}`}
              style={{ ["--dye" as string]: DYES[d].color }}
              onClick={() => lab.toggleDye(d)}
            >
              <span className="dot" /> 染料 {DYES[d].code}（{DYES[d].kind === "low" ? "低亲和" : "高亲和"}）
            </button>
          ))}
          <label className="check-chip">
            <input type="checkbox" checked={lab.overlayOther} onChange={(e) => lab.setOverlayOther(e.target.checked)} />
            叠加{lab.order === "AB" ? "乙(BA)" : "甲(AB)"}反次序
          </label>
        </div>
      </div>

      <svg ref={svgRef} viewBox={`0 0 ${VW} ${VH}`} className="bt-chart" role="img" aria-label="下游突破曲线">
        {/* 网格 */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const v = (yMax / yTicks) * i;
          const yy = y(v);
          return (
            <g key={`gy-${i}`}>
              <line x1={ML} x2={VW - MR} y1={yy} y2={yy} stroke="#e6edf0" strokeWidth={1} />
              <text x={ML - 8} y={yy + 4} textAnchor="end" className="axis-text">
                {v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(0) : v.toFixed(1)}
              </text>
            </g>
          );
        })}
        {xTicks.map((t) => (
          <g key={`gx-${t}`}>
            <line x1={x(t)} x2={x(t)} y1={MT} y2={VH - MB} stroke="#eef3f5" strokeWidth={1} />
            <text x={x(t)} y={VH - MB + 18} textAnchor="middle" className="axis-text">
              {t}h
            </text>
          </g>
        ))}
        <line x1={ML} x2={ML} y1={MT} y2={VH - MB} stroke="#9fb3bd" strokeWidth={1.4} />
        <line x1={ML} x2={VW - MR} y1={VH - MB} y2={VH - MB} stroke="#9fb3bd" strokeWidth={1.4} />
        <text x={16} y={MT + PH / 2} className="axis-title" transform={`rotate(-90 16 ${MT + PH / 2})`} textAnchor="middle">
          {metric === "conc" ? "浓度 C (mg/L)" : "质量通量 F (g/h)"}
        </text>
        <text x={ML + PW / 2} y={VH - 6} textAnchor="middle" className="axis-title">
          时间 t (h)
        </text>

        {/* 交互层（置于数据/峰标记之下，保证峰可点；指针捕获保证拖拽连续） */}
        <rect
          x={ML}
          y={MT}
          width={PW}
          height={PH}
          fill="transparent"
          className="chart-hit"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerLeave}
        />
        {brush && dragRef.current?.moved && (
          <rect
            x={x(Math.min(brush.x0, brush.x1))}
            y={MT}
            width={Math.abs(x(brush.x1) - x(brush.x0))}
            height={PH}
            fill="#0e7c86"
            opacity={0.16}
            stroke="#0e7c86"
            strokeWidth={1}
            pointerEvents="none"
          />
        )}

        {/* 积分窗底色 */}
        <rect x={x(lab.win[0])} y={MT} width={Math.max(0, x(lab.win[1]) - x(lab.win[0]))} height={PH} fill="#0e7c86" opacity={0.07} />
        <line x1={x(lab.win[0])} x2={x(lab.win[0])} y1={MT} y2={VH - MB} stroke="#0e7c86" strokeWidth={1.2} strokeDasharray="5 4" opacity={0.7} />
        <line x1={x(lab.win[1])} x2={x(lab.win[1])} y1={MT} y2={VH - MB} stroke="#0e7c86" strokeWidth={1.2} strokeDasharray="5 4" opacity={0.7} />

        {/* 反次序叠加 */}
        {lab.overlayOther && series.oA && (
          <path d={pathFor(series.oA)} fill="none" stroke={DYES[0].color} strokeWidth={1.6} strokeDasharray="6 4" opacity={0.45} />
        )}
        {lab.overlayOther && series.oB && (
          <path d={pathFor(series.oB)} fill="none" stroke={DYES[1].color} strokeWidth={1.6} strokeDasharray="6 4" opacity={0.45} />
        )}

        {/* 主曲线面积 + 线 */}
        {lab.visible[0] && (
          <>
            <path d={areaFor(series.A)} fill={DYES[0].color} opacity={0.08} />
            <path d={pathFor(series.A)} fill="none" stroke={DYES[0].color} strokeWidth={2.4} strokeLinejoin="round" />
          </>
        )}
        {lab.visible[1] && (
          <>
            <path d={areaFor(series.B)} fill={DYES[1].color} opacity={0.08} />
            <path d={pathFor(series.B)} fill="none" stroke={DYES[1].color} strokeWidth={2.4} strokeLinejoin="round" />
          </>
        )}

        {/* 回放游标 */}
        <line x1={x(cursorT)} x2={x(cursorT)} y1={MT} y2={VH - MB} stroke="#0f172a" strokeWidth={1.4} opacity={0.55} />
        {lab.visible[0] && <circle cx={x(cursorT)} cy={y(series.A[cursor])} r={4} fill={DYES[0].color} stroke="#fff" strokeWidth={1.5} />}
        {lab.visible[1] && <circle cx={x(cursorT)} cy={y(series.B[cursor])} r={4} fill={DYES[1].color} stroke="#fff" strokeWidth={1.5} />}

        {/* 峰标记 */}
        {lab.portPeaks.map((p) => {
          const px = x(p.t);
          const py = markerY(p);
          const isTail = p.cause !== "advection";
          const meta = CAUSE_META[p.cause];
          const selected = lab.selectedPeak?.id === p.id;
          if (!isTail) {
            if (!lab.visible[p.dye]) return null;
            return <circle key={p.id} cx={px} cy={py} r={3.4} fill={DYES[p.dye].color} stroke="#fff" strokeWidth={1.2} />;
          }
          return (
            <g
              key={p.id}
              className="peak-marker"
              onClick={(e) => {
                e.stopPropagation();
                lab.selectPeak(p);
              }}
            >
              <title>{`${p.causeLabel}｜染料${DYES[p.dye].code}｜t=${p.t.toFixed(1)}h｜${metric === "conc" ? `C=${p.conc.toFixed(3)} mg/L` : `F=${p.flux.toFixed(0)} g/h`}｜点击回放定位`}</title>
              {selected && <circle cx={px} cy={py} r={13} fill="none" stroke={meta.color} strokeWidth={2} className="peak-pulse" />}
              <circle cx={px} cy={py} r={8} fill={meta.color} stroke="#fff" strokeWidth={2.2} />
              <text x={px} y={py + 3.2} textAnchor="middle" fontSize={9} fontWeight={800} fill="#fff">
                {meta.short}
              </text>
              <text x={px} y={py - 12} textAnchor="middle" fontSize={11} fontWeight={700} fill={meta.color} className="peak-tag">
                {p.t.toFixed(0)}h
              </text>
              <circle cx={px} cy={py} r={16} fill="transparent" />
            </g>
          );
        })}

        {/* 悬停十字线 */}
        {hover && hoverK !== cursor && (
          <line x1={x(hover.t)} x2={x(hover.t)} y1={MT} y2={VH - MB} stroke="#64748b" strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
        )}

        {/* 悬停读数 */}
        {hover && (
          <g transform={`translate(${Math.min(x(hover.t) + 10, VW - 190)}, ${MT + 6})`} className="hover-tip">
            <rect width={178} height={58} rx={8} fill="rgba(15,23,42,0.92)" />
            <text x={10} y={18} fontSize={12} fontWeight={700} fill="#fff">
              t = {hover.t.toFixed(2)} h
            </text>
            <text x={10} y={36} fontSize={11.5} fill={DYES[0].color}>
              A: {metric === "conc" ? `${(series.A[hoverK!] ?? 0).toFixed(3)} mg/L` : `${(series.A[hoverK!] ?? 0).toFixed(0)} g/h`}
            </text>
            <text x={10} y={52} fontSize={11.5} fill={DYES[1].color}>
              B: {metric === "conc" ? `${(series.B[hoverK!] ?? 0).toFixed(3)} mg/L` : `${(series.B[hoverK!] ?? 0).toFixed(0)} g/h`}
            </text>
          </g>
        )}
      </svg>
      <div className="chart-hint">
        拖动框选积分窗 · 单击空白处把回放定位到该时刻 · 点击彩色尾峰标记查看成因并跳转回放（当前断面：{run.ports[pi].name}）
      </div>
    </div>
  );
}
