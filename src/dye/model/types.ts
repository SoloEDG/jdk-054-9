// 双染料竞争吸附 —— 类型定义

export type DyeId = 0 | 1;
/** AB = 先投染料 A（低亲和）后投染料 B（高亲和）；BA = 次序相反 */
export type OrderKey = "AB" | "BA";
export type CellKind = "trib" | "main" | "bay";
export type Cause = "advection" | "competition" | "scour" | "bay" | "sorption";

export interface DyeSpec {
  id: DyeId;
  code: "A" | "B";
  name: string;
  /** 竞争 Langmuir 亲和系数 K [m^3/g] */
  affinity: number;
  kind: "low" | "high";
  color: string;
  soft: string;
}

export interface DyeConfig {
  /** 总模拟时长 h */
  T: number;
  /** 内部积分步长 h */
  dt: number;
  /** 帧记录间隔 h */
  frameDt: number;
  /** 每次投放质量 g（两次总量相同） */
  massG: number;
  /** 两个投放槽位的开始时刻 h（槽位 0/1，染料身份由 order 决定） */
  injStart: [number, number];
  /** 单批次投放持续时长 h */
  injDur: number;
  // —— 河流水文（真实通量驱动）——
  qBase: number; // 主河基流 m^3/s
  wetCenter: number; // 干湿脉冲中心时刻 h
  wetAmp: number; // 脉冲增量峰值 m^3/s
  wetUp: number; // 上涨侧高斯尺度 h
  wetDown: number; // 退水侧高斯尺度 h
  dryFactor: number; // 枯水期基流系数
  dryStart: number;
  dryEnd: number;
  tribBase: number; // 支流基流 m^3/s
  tribAmp: number; // 支流脉冲增量
  // —— 岸土竞争吸附 ——
  affinity: [number, number]; // 染料 A/B 的 K
  kS: number; // 吸附松弛速率 1/h
  siteDensity: number; // 单位岸土体积的共享位点容量 g(染料当量)/m^3
  // —— 岸带交换 / 干湿面积 ——
  kBank: number; // 岸土渗透传导系数 m/h
  kDiff: number; // 界面传质系数 m/h（浓度驱动的孔隙水交换）
  scourK: number; // 高流量冲刷吸附态染料系数 1/h
  compK: number; // 高亲和染料对低亲和旧染料的竞争置换速率 1/h
  // —— 回水湾口 ——
  mouthG: number; // 挖通后湾口水力电导 m^3/(h·m)
  mouthBlock: number; // 挖通前坝槛/淤塞电导比例
  mouthDiff: number; // 湾口混合传质当量 m^3/h（挖通后）
  mouthDiffBlock: number; // 挖通前湾口混合传质比例
  bayDigK: number; // 挖通后疏浚扰动使湾内吸附态染料释放的速率 1/h
  bayOpenTime: number; // 挖通时刻 h
}

export interface Cell {
  id: number;
  kind: CellKind;
  region: string;
  name: string;
  dx: number; //  cell 长度 m
  width: number; // 河宽 m
  manning: number;
  slope: number;
  bankWidth: number; // 岸带水平展宽 m
  bankDepth: number; // 岸带最大饱和高度 m
  poro: number; // 孔隙度
  /** 共享吸附位总容量 g（A/B 竞争） */
  smax: number;
  /** 参考交换面积 2*dx*bankDepth m^2 */
  aexRef: number;
  /** 沿程桩号 km */
  alongKm: number;
  // —— SVG 布局坐标 ——
  sx: number;
  sy: number;
}

export interface PortDef {
  id: string;
  name: string;
  short: string;
  /** 对应的有向边下标（见 engine.buildEdges） */
  edge: number;
  /** 断面在图上的坐标 */
  px: number;
  py: number;
  desc: string;
}

export interface DiagRates {
  /** 吸附位净增加速率（正=吸附）g/h */
  sorbNet: [number, number];
  /** 吸附解吸释放速率（S 减少部分）g/h */
  sorbRelease: [number, number];
  /** 竞争置换速率：[0]=A 被 B 挤回孔隙的质量速率 g/h */
  comp: [number, number];
  /** 高流量冲刷岸面吸附态染料速率 g/h */
  scour: [number, number];
  /** 河水→岸土 染料质量速率 g/h */
  bankFill: [number, number];
  /** 岸土→河水 染料质量速率 g/h */
  bankDrain: [number, number];
  /** 主河→湾 染料质量速率 g/h */
  mouthIn: [number, number];
  /** 湾→主河 染料质量速率 g/h */
  mouthOut: [number, number];
}

export interface Frame {
  t: number;
  depth: number[]; // 各 cell 水深 m
  vc: number[]; // 河道/湾内水体积 m^3
  vb: number[]; // 岸带孔隙水体积 m^3
  w: number[][]; // [dye][cell] 水中染料质量 g
  p: number[][]; // [dye][cell] 岸土孔隙水中染料 g
  s: number[][]; // [dye][cell] 吸附在共享位点上的染料 g
  qCell: number[]; // 各重力 cell 当时额定流量 m^3/s
  injected: [number, number];
  out: [number, number]; // 域出口累计 g
  outWater: number; // 出口累计水量 m^3
  bayOpen: boolean;
  qBoundary: number; // 主河边界 Q m^3/s
  portFlux: number[][]; // [port][dye] 断面净通量 g/h
  portQ: number[]; // [port] 断面过水流量 m^3/s
  diag: DiagRates;
}

export interface BudgetRow {
  t: number;
  injected: [number, number];
  water: [number, number];
  pore: [number, number];
  adsorbed: [number, number];
  out: [number, number];
  residual: [number, number];
  residualPct: [number, number];
  sitesFree: number; // 全河段空闲位点当量 g
  sitesA: number;
  sitesB: number;
}

export interface PeakEvidence {
  windowH: number;
  sorbRelease: [number, number];
  sorbNet: [number, number];
  comp: [number, number];
  scour: [number, number];
  bankDrain: [number, number];
  mouthOut: [number, number];
  qMean: number;
  qMax: number;
  dQdtMax: number;
  competitorUptake: number;
  oldDyeInjTime: number;
  competitorInjTime: number;
  distanceKmFromBay: number | null;
}

export interface Peak {
  id: string;
  portId: string;
  portName: string;
  dye: DyeId;
  k: number;
  t: number;
  flux: number; // g/h
  conc: number; // mg/L (= g/m^3)
  q: number; // m^3/s
  prominence: number;
  cause: Cause;
  causeLabel: string;
  confidence: number;
  reason: string;
  evidence: PeakEvidence;
  /** 峰值前后窗口内该峰染料的积分质量 g */
  windowMassG: number;
}

export interface RunResult {
  order: OrderKey;
  config: DyeConfig;
  dyes: [DyeSpec, DyeSpec];
  cells: Cell[];
  ports: PortDef[];
  edges: Array<{ from: number; to: number; kind: string }>;
  edgeCount: number;
  frames: Frame[];
  budget: BudgetRow[];
  finalBudget: BudgetRow;
  wallMs: number;
  maxResidualG: number;
}
