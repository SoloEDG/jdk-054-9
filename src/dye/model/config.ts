import type { Cell, DyeConfig, DyeSpec, PortDef } from "./types";

export const DYES: [DyeSpec, DyeSpec] = [
  {
    id: 0,
    code: "A",
    name: "染料 A",
    affinity: 0.35,
    kind: "low",
    color: "#f25c05",
    soft: "#fde4d0",
  },
  {
    id: 1,
    code: "B",
    name: "染料 B",
    affinity: 6.0,
    kind: "high",
    color: "#6d3fb5",
    soft: "#e7ddf7",
  },
];

export const DEFAULT_CONFIG: DyeConfig = {
  T: 96,
  dt: 0.05,
  frameDt: 0.25,
  massG: 10000,
  injStart: [2.0, 14.0],
  injDur: 0.6,
  qBase: 7.0,
  wetCenter: 38,
  wetAmp: 24,
  wetUp: 2.6,
  wetDown: 4.6,
  dryFactor: 0.8,
  dryStart: 52,
  dryEnd: 88,
  tribBase: 1.2,
  tribAmp: 0.9,
  affinity: [0.35, 6.0],
  kS: 1.4,
  siteDensity: 1.2,
  kBank: 2.6,
  kDiff: 0.9,
  scourK: 0.1,
  compK: 6.0,
  mouthG: 12000,
  mouthBlock: 0.08,
  mouthDiff: 12000,
  mouthDiffBlock: 0.35,
  bayDigK: 1.5,
  bayOpenTime: 27,
};

export const N_TRIB = 8;
export const N_MAIN = 40;
export const N_BAY = 3;
export const J_CONF = 10; // 支流汇入的主河 cell 局部序号
export const J_BAY = 26; // 回水湾挂接的主河 cell 局部序号

/** 水文过程线：主河边界流量 m^3/s */
export function mainHydrograph(t: number, c: DyeConfig): number {
  const g = pulse(t, c.wetCenter, c.wetUp, c.wetDown, c.wetAmp);
  let q = c.qBase + g;
  if (t >= c.dryStart && t <= c.dryEnd) {
    // 枯水期缓慢降到 dryFactor，结束后恢复
    const u = (t - c.dryStart) / (c.dryEnd - c.dryStart);
    const dip = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
    q *= 1 - (1 - c.dryFactor) * dip;
  }
  return q;
}

export function tribHydrograph(t: number, c: DyeConfig): number {
  const g = pulse(t, c.wetCenter, c.wetUp, c.wetDown, c.tribAmp);
  return c.tribBase + g;
}

function pulse(t: number, center: number, sUp: number, sDown: number, amp: number): number {
  const s = t < center ? sUp : sDown;
  return amp * Math.exp(-0.5 * ((t - center) / s) ** 2);
}

/** 曼宁矩形断面额定流量 Q m^3/s，h 为水深 m */
export function ratingQ(h: number, cell: Pick<Cell, "width" | "manning" | "slope">): number {
  if (h <= 1e-6) return 0;
  const area = cell.width * h;
  const radius = h; // 宽浅河道 R≈h
  return (1 / cell.manning) * area * radius ** (2 / 3) * Math.sqrt(cell.slope);
}

/** 由 Q 反算水深 */
export function depthFromQ(q: number, cell: Pick<Cell, "width" | "manning" | "slope">): number {
  const k = Math.sqrt(cell.slope) / cell.manning; // Q = k * w * h^(5/3)
  const v = q / (k * cell.width);
  return Math.max(0.02, v ** (3 / 5));
}

// —— SVG 示意布局（viewBox 1040 x 560）——
export const VB_W = 1040;
export const VB_H = 560;

export interface Point {
  x: number;
  y: number;
}

export function mainPoint(j: number): Point {
  const x = 70 + (j * (900 - 0)) / (N_MAIN - 1);
  const y = 318 + 30 * Math.sin(j * 0.42 + 0.3) + 9 * Math.sin(j * 0.13 + 1.2);
  return { x, y };
}

export function tribPoint(k: number, mouth: Point): Point {
  // 二次贝塞尔：上游 (118, 46) → 控制点 → 汇口
  const p0 = { x: 118, y: 44 };
  const p1 = { x: mouth.x - 70, y: 118 };
  const t = k / (N_TRIB - 1);
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * mouth.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * mouth.y,
  };
}

export function bayPoint(k: number, attach: Point): Point {
  // 湾内 3 个 cell：从挂接点向下游方向弯入
  const base = [
    { dx: 18, dy: 34 },
    { dx: 78, dy: 78 },
    { dx: 150, dy: 96 },
  ];
  const b = base[k];
  return { x: attach.x + b.dx, y: attach.y + b.dy };
}

export function buildCells(): Cell[] {
  const cells: Cell[] = [];
  const mouth = mainPoint(J_CONF);
  const attach = mainPoint(J_BAY);

  for (let k = 0; k < N_TRIB; k++) {
    const p = tribPoint(k, mouth);
    const bankWidth = 3.2;
    const bankDepth = 1.7;
    const dx = 150;
    cells.push({
      id: cells.length,
      kind: "trib",
      region: "支流",
      name: `支流 T${k}`,
      dx,
      width: 10 + (k / (N_TRIB - 1)) * 3,
      manning: 0.04,
      slope: 0.004,
      bankWidth,
      bankDepth,
      poro: 0.32,
      smax: 0,
      aexRef: 2 * dx * bankDepth,
      alongKm: k * dx / 1000,
      sx: p.x,
      sy: p.y,
    });
  }

  for (let j = 0; j < N_MAIN; j++) {
    const p = mainPoint(j);
    const bankWidth = 4.2;
    const bankDepth = 2.1;
    const dx = 300;
    cells.push({
      id: cells.length,
      kind: "main",
      region: j < 13 ? "主河上段" : j < 26 ? "主河中段" : "主河下段",
      name: `主河 M${j}`,
      dx,
      width: 22 + (j / (N_MAIN - 1)) * 18,
      manning: 0.03,
      slope: 0.0012,
      bankWidth,
      bankDepth,
      poro: 0.35,
      smax: 0,
      aexRef: 2 * dx * bankDepth,
      alongKm: (J_CONF * 150 + j * dx) / 1000, // 从支流口起算桩号近似
      sx: p.x,
      sy: p.y,
    });
  }

  for (let k = 0; k < N_BAY; k++) {
    const p = bayPoint(k, attach);
    const bankWidth = 8.0;
    const bankDepth = 2.2;
    const dx = 150;
    cells.push({
      id: cells.length,
      kind: "bay",
      region: "回水湾",
      name: `回水湾 B${k}`,
      dx,
      width: 55 + k * 18,
      manning: 0.05,
      slope: 0.0004,
      bankWidth,
      bankDepth,
      poro: 0.38,
      smax: 0,
      aexRef: 2 * dx * bankDepth,
      alongKm: (J_BAY * 300) / 1000 + (k * dx) / 1000,
      sx: p.x,
      sy: p.y,
    });
  }

  // 共享位点容量：与岸土体积成正比（两种染料竞争同一池）
  for (const cell of cells) {
    const bulk = cell.bankWidth * cell.bankDepth * cell.dx;
    cell.smax = bulk * DEFAULT_CONFIG.siteDensity;
  }
  return cells;
}

/** 有向重力边定义（与 engine 的边下标严格对应） */
export interface EdgeDef {
  from: number;
  to: number; // -1 表示域出口
  kind: "trib" | "main" | "outlet";
}

export function buildEdges(cells: Cell[]): EdgeDef[] {
  const e: EdgeDef[] = [];
  const T0 = 0;
  const Tlast = N_TRIB - 1; // 7
  const M0 = N_TRIB; // 8
  const MJ = N_TRIB + J_CONF; // 18
  const Mlast = N_TRIB + N_MAIN - 1; // 47
  for (let k = T0; k < Tlast; k++) e.push({ from: k, to: k + 1, kind: "trib" });
  e.push({ from: Tlast, to: MJ, kind: "trib" }); // 支流口 → 汇口
  for (let j = 0; j < N_MAIN - 1; j++)
    e.push({ from: N_TRIB + j, to: N_TRIB + j + 1, kind: "main" });
  e.push({ from: Mlast, to: -1, kind: "outlet" });
  return e;
}

function edgeMidpoint(cells: Cell[], from: number, to: number): Point {
  const a = cells[from];
  const b = to >= 0 ? cells[to] : { sx: a.sx + 26, sy: a.sy + 6 };
  return { x: (a.sx + b.sx) / 2, y: (a.sy + b.sy) / 2 };
}

export function buildPorts(cells: Cell[], edges: EdgeDef[]): PortDef[] {
  const idx = (pred: (e: EdgeDef, i: number) => boolean) => edges.findIndex(pred);
  const tribMouthEdge = idx((e) => e.from === N_TRIB - 1 && e.to === N_TRIB + J_CONF);
  const conflEdge = idx((e) => e.from === N_TRIB + J_CONF && e.to === N_TRIB + J_CONF + 1);
  const upperEdge = idx((e) => e.from === N_TRIB + 14 && e.to === N_TRIB + 15);
  const bayUpEdge = idx((e) => e.from === N_TRIB + J_BAY - 1 && e.to === N_TRIB + J_BAY);
  const bayOutEdge = idx((e) => e.from === N_TRIB + J_BAY && e.to === N_TRIB + J_BAY + 1);
  const outletEdge = edges.length - 1;
  const defs: Array<Omit<PortDef, "px" | "py"> & { edge: number }> = [
    {
      id: "trib",
      name: "支流出口断面",
      short: "支口",
      edge: tribMouthEdge,
      desc: "支流汇入主河前的控制断面，核对两种染料从支流进入主河的通量。",
    },
    {
      id: "confl",
      name: "汇口下游断面",
      short: "汇口",
      edge: conflEdge,
      desc: "汇入口下游首个控制断面，记录两股水流混合后的首峰。",
    },
    {
      id: "upper",
      name: "主河上段断面",
      short: "上段",
      edge: upperEdge,
      desc: "竞争吸附最强烈的河段下游，可观察旧染料被置换后的早期尾峰。",
    },
    {
      id: "bayUp",
      name: "湾上游断面",
      short: "湾上",
      edge: bayUpEdge,
      desc: "回水湾挂接点上游，区分湾段之前已形成的信号。",
    },
    {
      id: "bayOut",
      name: "湾下游断面",
      short: "湾下",
      edge: bayOutEdge,
      desc: "回水湾挂接点下游，挖通后湾内旧染料释放首先通过这里。",
    },
    {
      id: "outlet",
      name: "河口出口断面",
      short: "出口",
      edge: outletEdge,
      desc: "整个计算河网的域出口，用于完整质量收支与下游曲线。",
    },
  ];
  return defs.map((d) => {
    const e = edges[d.edge];
    const p = edgeMidpoint(cells, e.from, e.to);
    return { ...d, px: p.x, py: p.y };
  });
}

/** 投放槽位 → 染料 id（由次序决定） */
export function dyeAtSlot(order: "AB" | "BA", slot: number): 0 | 1 {
  if (order === "AB") return slot === 0 ? 0 : 1; // 先 A 后 B
  return slot === 0 ? 1 : 0; // 先 B 后 A
}

/** 染料 → 投放槽位 */
export function slotOfDye(order: "AB" | "BA", dye: number): number {
  return dyeAtSlot(order, 0) === dye ? 0 : 1;
}

/** 积分窗预设 */
export const WINDOW_PRESETS: Array<{ name: string; t0: number; t1: number; hint: string }> = [
  { name: "全程 0–96h", t0: 0, t1: 96, hint: "完整收支" },
  { name: "首峰段 0–16h", t0: 0, t1: 16, hint: "两次对流主脉冲" },
  { name: "竞争段 15–27h", t0: 15, t1: 27, hint: "高亲和置换旧染料" },
  { name: "湾释放 26–44h", t0: 26, t1: 44, hint: "挖通回水湾" },
  { name: "冲刷段 34–52h", t0: 34, t1: 52, hint: "干湿脉冲岸带排水" },
  { name: "长尾 60–96h", t0: 60, t1: 96, hint: "缓慢解吸" },
];
