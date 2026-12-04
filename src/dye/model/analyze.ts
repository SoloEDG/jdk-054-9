import { slotOfDye } from "./config";
import type {
  Cause,
  DyeId,
  Peak,
  PeakEvidence,
  RunResult,
} from "./types";

export const CAUSE_META: Record<
  Cause,
  { label: string; color: string; bg: string; short: string; hint: string }
> = {
  advection: {
    label: "对流主峰",
    color: "#475569",
    bg: "#e2e8f0",
    short: "主峰",
    hint: "染料随河流通量下泄的第一道峰",
  },
  competition: {
    label: "竞争置换",
    color: "#c2410c",
    bg: "#ffedd5",
    short: "竞争",
    hint: "后来的高亲和染料占用共享位点，把先吸附的旧染料挤回水中",
  },
  scour: {
    label: "干湿冲刷",
    color: "#0369a1",
    bg: "#e0f2fe",
    short: "冲刷",
    hint: "干湿脉冲改变交换面积，高流量冲刷岸面并带动岸带排水",
  },
  bay: {
    label: "湾口释放",
    color: "#7c3aed",
    bg: "#ede9fe",
    short: "湾峰",
    hint: "挖通回水湾后，湾内当时的水相/吸附态旧染料继续释放",
  },
  sorption: {
    label: "缓慢解吸",
    color: "#0f766e",
    bg: "#ccfbf1",
    short: "解吸",
    hint: "枯水期交换面积缩小，位点染料缓慢解吸形成宽缓长尾",
  },
};

const FRAME_DT = 0.25;

/** 轻平滑 + 峰检测：主峰用全局突出度，尾峰用局部窗突出度（捕捉叠在衰减尾上的事件鼓包） */
export function detectPeakIndices(
  ys: number[],
  opts: { minDistFrames?: number; minRelProm?: number; minRelHeight?: number } = {},
): Array<{ k: number; y: number; prom: number }> {
  const minDist = opts.minDistFrames ?? 6;
  const minRelProm = opts.minRelProm ?? 0.05;
  const minRelHeight = opts.minRelHeight ?? 0.02;
  if (ys.length < 5) return [];
  const smooth = ys.map((_, i) => {
    const a = ys[Math.max(0, i - 1)];
    const b = ys[i];
    const c = ys[Math.min(ys.length - 1, i + 1)];
    return (a + 2 * b + c) / 4;
  });
  const maxY = Math.max(...smooth);
  if (maxY <= 1e-9) return [];
  const localW = Math.round(6 / FRAME_DT); // 局部突出度窗 ±6h
  const cand: Array<{ k: number; y: number; prom: number }> = [];
  for (let i = 1; i < smooth.length - 1; i++) {
    if (!(smooth[i] >= smooth[i - 1] && smooth[i] > smooth[i + 1])) continue;
    const y = smooth[i];
    // 全局突出度（向最近更高峰扫描）
    let l = i - 1;
    let minL = y;
    while (l > 0 && smooth[l] <= y) {
      minL = Math.min(minL, smooth[l]);
      l--;
    }
    let r = i + 1;
    let minR = y;
    while (r < smooth.length - 1 && smooth[r] <= y) {
      minR = Math.min(minR, smooth[r]);
      r++;
    }
    const globalProm = y - Math.max(minL, minR);
    // 局部窗突出度（尾峰识别）
    let lMin = Infinity;
    let rMin = Infinity;
    for (let j = Math.max(0, i - localW); j < i; j++) lMin = Math.min(lMin, smooth[j]);
    for (let j = i + 1; j <= Math.min(smooth.length - 1, i + localW); j++) rMin = Math.min(rMin, smooth[j]);
    const localProm = y - Math.max(lMin === Infinity ? y : lMin, rMin === Infinity ? y : rMin);
    const isMajor = y >= maxY * minRelHeight && globalProm >= maxY * minRelProm;
    const isTailBump =
      y >= 3 && localProm >= Math.max(5, 0.12 * y) && y < maxY * 0.6;
    if (isMajor || isTailBump) {
      cand.push({ k: i, y, prom: Math.max(globalProm, localProm) });
    }
  }
  cand.sort((a, b) => b.prom - a.prom);
  const kept: Array<{ k: number; y: number; prom: number }> = [];
  for (const c of cand) {
    if (kept.every((p) => Math.abs(p.k - c.k) >= minDist)) kept.push(c);
  }
  return kept.sort((a, b) => a.k - b.k);
}

function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function buildEvidence(run: RunResult, pi: number, d: DyeId, k: number): PeakEvidence {
  const frames = run.frames;
  const t = frames[k].t;
  const half = 3;
  const i0 = Math.max(0, k - Math.round(half / FRAME_DT));
  const i1 = Math.min(frames.length - 1, k + Math.round(half / FRAME_DT));
  const slice = (fn: (f: (typeof frames)[number]) => number) => {
    const out: number[] = [];
    for (let i = i0; i <= i1; i++) out.push(fn(frames[i]));
    return out;
  };
  const other = (1 - d) as DyeId;
  const tInjD = run.config.injStart[slotOfDye(run.order, d)];
  const tInjO = run.config.injStart[slotOfDye(run.order, other)];
  const mouthMaxD = Math.max(...frames.map((f) => f.diag.mouthOut[d]));
  const qSeries = slice((f) => f.qBoundary);
  const dQ: number[] = [];
  for (let i = Math.max(1, i0); i <= i1; i++) {
    dQ.push(Math.abs(frames[i].qBoundary - frames[i - 1].qBoundary) / FRAME_DT);
  }
  // 端口相对湾挂接点的沿程距离
  const edgeDef = run.edges[run.ports[pi].edge];
  const bayAttach = run.cells.find((c) => c.id === 8 + 26);
  let distBay: number | null = null;
  if (edgeDef && bayAttach && (edgeDef.kind === "main" || edgeDef.kind === "outlet")) {
    const fromCell = run.cells[edgeDef.from];
    if (fromCell) distBay = fromCell.alongKm - bayAttach.alongKm;
  }
  return {
    windowH: half * 2,
    sorbRelease: [mean(slice((f) => f.diag.sorbRelease[0])), mean(slice((f) => f.diag.sorbRelease[1]))],
    sorbNet: [mean(slice((f) => f.diag.sorbNet[0])), mean(slice((f) => f.diag.sorbNet[1]))],
    comp: [mean(slice((f) => f.diag.comp[0])), mean(slice((f) => f.diag.comp[1]))],
    scour: [mean(slice((f) => f.diag.scour[0])), mean(slice((f) => f.diag.scour[1]))],
    bankDrain: [mean(slice((f) => f.diag.bankDrain[0])), mean(slice((f) => f.diag.bankDrain[1]))],
    mouthOut: [mean(slice((f) => f.diag.mouthOut[0])), mean(slice((f) => f.diag.mouthOut[1]))],
    qMean: mean(qSeries),
    qMax: Math.max(...qSeries),
    dQdtMax: dQ.length ? Math.max(...dQ) : 0,
    competitorUptake: mean(slice((f) => f.diag.sorbNet[other])),
    oldDyeInjTime: Math.min(tInjD, tInjO),
    competitorInjTime: tInjO,
    distanceKmFromBay: distBay,
  };
}

function classify(
  run: RunResult,
  pi: number,
  d: DyeId,
  k: number,
  prom: number,
): { cause: Cause; confidence: number; reason: string } {
  const cfg = run.config;
  const frames = run.frames;
  const t = frames[k].t;
  const ev = buildEvidence(run, pi, d, k);
  const other = (1 - d) as DyeId;
  const tInjD = cfg.injStart[slotOfDye(run.order, d)];
  const tInjO = cfg.injStart[slotOfDye(run.order, other)];
  const code = d === 0 ? "A" : "B";
  const otherCode = other === 0 ? "A" : "B";
  const Kd = cfg.affinity[d];
  const Ko = cfg.affinity[other];

  // 1) 投放后传播到该断面的对流主峰
  if (t - tInjD <= 10.5) {
    return {
      cause: "advection",
      confidence: 0.92,
      reason: `染料 ${code} 在 t=${tInjD.toFixed(1)} h 投放，随支流—主河通量传播约 ${(t - tInjD).toFixed(1)} h 到达${run.ports[pi].name}，形成对流主峰（未计岸带滞留）。`,
    };
  }

  const scores: Array<{ cause: Cause; score: number; reason: string }> = [];

  // 2) 回水湾释放（仅湾下游断面与出口；时间窗在挖通之后）
  const mouthMaxD = Math.max(...frames.map((f) => f.diag.mouthOut[d]));
  const downstreamOfBay = run.ports[pi].id === "bayOut" || run.ports[pi].id === "outlet";
  const bayLag = run.ports[pi].id === "outlet" ? 2.2 : 0.4;
  const bayTiming =
    t >= cfg.bayOpenTime - 0.5 && t <= cfg.bayOpenTime + 27 + bayLag && t >= cfg.bayOpenTime + bayLag - 2;
  const mouthStrength = mouthMaxD > 1e-6 ? ev.mouthOut[d] / mouthMaxD : 0;
  if (downstreamOfBay && bayTiming && (ev.mouthOut[d] > 2 || mouthStrength > 0.12)) {
    const score = Math.min(
      0.98,
      0.55 + 0.3 * Math.min(1, ev.mouthOut[d] / Math.max(20, mouthMaxD * 0.5)) + 0.1 * mouthStrength,
    );
    scores.push({
      cause: "bay",
      score,
      reason: `t=${cfg.bayOpenTime.toFixed(0)} h 挖通回水湾后 ${(t - cfg.bayOpenTime).toFixed(1)} h 出现该峰。窗口内湾口向主河释放染料 ${code} 的平均速率为 ${ev.mouthOut[d].toFixed(0)} g/h（全程湾口峰值 ${mouthMaxD.toFixed(0)} g/h）；湾内水相与岸土吸附态在挖通时刻的实际存量被继续释放，而非重新初始化。`,
    });
  }

  // 3) 竞争置换：本染料先投、竞争染料后投且亲和力显著更高
  const isOld = tInjD < tInjO - 0.5;
  const competitorHigh = Ko > Kd * 4;
  const compTiming = t >= tInjO + 2 && t <= tInjO + 26;
  const compSignal = ev.comp[d] > 3 || ev.sorbNet[d] < -1 || ev.sorbRelease[d] > 8;
  if (isOld && competitorHigh && compTiming && (ev.competitorUptake > 15 || compSignal)) {
    const strength =
      Math.min(1, ev.comp[d] / 120) * 0.45 +
      Math.min(1, ev.competitorUptake / 250) * 0.25 +
      Math.min(1, ev.sorbRelease[d] / 100) * 0.3;
    scores.push({
      cause: "competition",
      score: Math.min(0.98, 0.62 + strength * 0.36),
      reason: `染料 ${code} 先于高亲和染料 ${otherCode}（K=${Ko} vs ${Kd} m³/g）进入岸土并占据有限共享位点；${otherCode} 投放后在同一批岸土上快速吸附（窗口内 ${otherCode} 净吸附 ${ev.competitorUptake.toFixed(0)} g/h），以更强亲和力竞争位点，把已吸附的 ${code} 挤回水里——窗口内直接竞争置换 ${ev.comp[d].toFixed(0)} g/h、${code} 解吸释放合计 ${ev.sorbRelease[d].toFixed(0)} g/h。该尾峰由投放次序引发的竞争置换直接造成。`,
    });
  }

  // 4) 干湿脉冲冲刷
  const wetStart = cfg.wetCenter - 2.2 * cfg.wetUp;
  const wetEnd = cfg.wetCenter + 2.4 * cfg.wetDown;
  const hydraulic = ev.qMax >= cfg.qBase * 1.3 || ev.dQdtMax > 0.9;
  const releaseSignal = ev.scour[d] > 1.5 || ev.bankDrain[d] > 8 || ev.sorbRelease[d] > 12;
  if (t >= wetStart - 2 && t <= wetEnd + 4 && hydraulic && releaseSignal) {
    const strength =
      Math.min(1, ev.scour[d] / 40) * 0.4 +
      Math.min(1, ev.bankDrain[d] / 60) * 0.3 +
      Math.min(1, Math.max(0, ev.qMax / cfg.qBase - 1) / 2) * 0.3;
    scores.push({
      cause: "scour",
      score: Math.min(0.96, 0.58 + strength * 0.38),
      reason: `该峰落在干湿脉冲期间（流量 ${ev.qMean.toFixed(1)}→峰值 ${ev.qMax.toFixed(1)} m³/s，最大涨落率 ${ev.dQdtMax.toFixed(1)} m³/s/h）。水位升降使真实岸带交换面积（2·dx·h）数倍变化：涨水期河水灌入岸带，退水期染料-rich 孔隙水排出，高流量剪应力同时冲刷岸面吸附态染料（窗口冲刷 ${ev.scour[d].toFixed(0)} g/h、岸带排水 ${ev.bankDrain[d].toFixed(0)} g/h），形成冲刷尾峰。`,
    });
  }

  // 5) 缓慢解吸长尾（兜底）
  if (t > 22) {
    const late = t > cfg.wetCenter + 10;
    const sustained = ev.sorbRelease[d] > 2 || ev.bankDrain[d] > 2;
    scores.push({
      cause: "sorption",
      score: late && sustained ? 0.55 + Math.min(0.3, ev.sorbRelease[d] / 200) : 0.4,
      reason: `主脉冲与事件峰之后进入低流量/枯水阶段，水位下降使岸带真实交换面积缩小，位点上滞留的染料 ${code} 以低速率解吸并经孔隙水交换回河（窗口解吸 ${ev.sorbRelease[d].toFixed(0)} g/h、岸带排水 ${ev.bankDrain[d].toFixed(0)} g/h），构成宽缓尾峰。`,
    });
  }

  if (scores.length === 0) {
    return {
      cause: "sorption",
      confidence: 0.4,
      reason: `t=${t.toFixed(1)} h 的局部峰缺少强烈过程信号，按缓慢释放尾峰处理。`,
    };
  }
  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];
  void prom;
  return { cause: best.cause, confidence: Math.round(best.score * 100) / 100, reason: best.reason };
}

const peakCache = new WeakMap<RunResult, Map<string, Peak[]>>();

export function getPortPeaks(run: RunResult, portId: string): Peak[] {
  let byPort = peakCache.get(run);
  if (!byPort) {
    byPort = new Map();
    peakCache.set(run, byPort);
  }
  const cached = byPort.get(portId);
  if (cached) return cached;
  const pi = run.ports.findIndex((p) => p.id === portId);
  if (pi < 0) return [];
  const out: Peak[] = [];
  for (const d of [0, 1] as DyeId[]) {
    const ys = run.frames.map((f) => f.portFlux[pi][d]);
    const idx = detectPeakIndices(ys, { minDistFrames: 6, minRelProm: 0.025, minRelHeight: 0.02 });
    for (const p of idx) {
      const frame = run.frames[p.k];
      const qh = frame.portQ[pi] * 3600;
      const conc = qh > 1e-6 ? p.y / qh : 0;
      const cls = classify(run, pi, d, p.k, p.prom);
      const win = integrateWindow(run, portId, d, frame.t - 2, frame.t + 2);
      out.push({
        id: `${run.order}-${portId}-${d}-${p.k}`,
        portId,
        portName: run.ports[pi].name,
        dye: d,
        k: p.k,
        t: frame.t,
        flux: p.y,
        conc,
        q: frame.portQ[pi],
        prominence: p.prom,
        cause: cls.cause,
        causeLabel: CAUSE_META[cls.cause].label,
        confidence: cls.confidence,
        reason: cls.reason,
        evidence: buildEvidence(run, pi, d, p.k),
        windowMassG: win.massG,
      });
    }
  }
  out.sort((a, b) => a.t - b.t);
  byPort.set(portId, out);
  return out;
}

export function getPeakRegistry(run: RunResult): Record<string, Peak> {
  const reg: Record<string, Peak> = {};
  for (const p of run.ports) for (const pk of getPortPeaks(run, p.id)) reg[pk.id] = pk;
  return reg;
}

/** 尾峰档案：出口与湾下游断面的非主脉冲峰，按时间排序 */
export function collectKeyPeaks(run: RunResult): Peak[] {
  const seen = new Set<string>();
  const list: Peak[] = [];
  for (const portId of ["bayOut", "outlet", "upper"]) {
    for (const pk of getPortPeaks(run, portId)) {
      if (pk.cause === "advection") continue;
      const key = `${pk.cause}-${pk.dye}-${Math.round(pk.t / 2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(pk);
    }
  }
  return list.sort((a, b) => a.t - b.t);
}

export interface WindowIntegral {
  massG: number;
  peakFlux: number;
  peakConc: number;
  peakT: number;
}

/** 梯形积分指定断面、染料、时间窗的通量 */
export function integrateWindow(
  run: RunResult,
  portId: string,
  dye: DyeId,
  t0: number,
  t1: number,
): WindowIntegral {
  const pi = run.ports.findIndex((p) => p.id === portId);
  if (pi < 0 || t1 <= t0) return { massG: 0, peakFlux: 0, peakConc: 0, peakT: t0 };
  const fr = run.frames;
  let mass = 0;
  let peakFlux = 0;
  let peakConc = 0;
  let peakT = t0;
  for (let k = 0; k < fr.length - 1; k++) {
    const ta = fr[k].t;
    const tb = fr[k + 1].t;
    if (tb < t0 || ta > t1) continue;
    const ya = fr[k].portFlux[pi][dye];
    const yb = fr[k + 1].portFlux[pi][dye];
    const lo = Math.max(ta, t0);
    const hi = Math.min(tb, t1);
    if (hi > lo) {
      const fa = (lo - ta) / (tb - ta);
      const yLo = ya + (yb - ya) * fa;
      const fb = (hi - ta) / (tb - ta);
      const yHi = ya + (yb - ya) * fb;
      mass += ((yLo + yHi) / 2) * (hi - lo);
    }
    for (const [tt, yy, kk] of [
      [ta, ya, k],
      [tb, yb, k + 1],
    ] as Array<[number, number, number]>) {
      if (tt >= t0 && tt <= t1 && yy > peakFlux) {
        peakFlux = yy;
        peakT = tt;
        const qh = fr[kk].portQ[pi] * 3600;
        peakConc = qh > 1e-6 ? yy / qh : 0;
      }
    }
  }
  return { massG: Math.max(0, mass), peakFlux, peakConc, peakT };
}

/** 点击尾峰后，定位窗口内该染料质量下降最显著的岸土 cell（用于地图高亮） */
export function hotCellsForPeak(run: RunResult, peak: Peak): Array<{ cellId: number; score: number }> {
  const k0 = Math.max(0, peak.k - 12);
  const k1 = Math.min(run.frames.length - 1, peak.k + 4);
  const d = peak.dye;
  const scored = run.cells.map((c) => {
    const dropS = run.frames[k0].s[d][c.id] - run.frames[k1].s[d][c.id];
    const dropP = run.frames[k0].p[d][c.id] - run.frames[k1].p[d][c.id];
    let score = Math.max(0, dropS) + 0.5 * Math.max(0, dropP);
    if (peak.cause === "bay" && c.kind === "bay") score += 1_000_000;
    if (peak.cause === "bay" && c.id === 8 + 26) score += 500_000;
    return { cellId: c.id, score };
  });
  return scored
    .filter((x) => x.score > 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

/** 某个时刻按区域汇总存量（kg） */
export function regionStocks(run: RunResult, k: number) {
  const f = run.frames[Math.max(0, Math.min(run.frames.length - 1, k))];
  const regions = ["支流", "主河上段", "主河中段", "主河下段", "回水湾"];
  return regions.map((region) => {
    const cells = run.cells.filter((c) => c.region === region);
    const sum = (arr: number[][], d: DyeId) => cells.reduce((acc, c) => acc + arr[d][c.id], 0);
    return {
      region,
      waterA: sum(f.w, 0),
      waterB: sum(f.w, 1),
      poreA: sum(f.p, 0),
      poreB: sum(f.p, 1),
      adsA: sum(f.s, 0),
      adsB: sum(f.s, 1),
      smax: cells.reduce((acc, c) => acc + c.smax, 0),
      sitesA: cells.reduce((acc, c) => acc + f.s[0][c.id] + f.s[1][c.id], 0),
    };
  });
}
