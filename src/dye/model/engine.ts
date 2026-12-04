import {
  DYES,
  N_BAY,
  N_MAIN,
  buildCells,
  buildEdges,
  buildPorts,
  depthFromQ,
  dyeAtSlot,
  mainHydrograph,
  ratingQ,
  tribHydrograph,
} from "./config";
import type {
  BudgetRow,
  Cell,
  DyeConfig,
  Frame,
  OrderKey,
  RunResult,
} from "./types";

const D_MAIN = 25; // m^2/s 纵向弥散
const D_TRIB = 8;
const D_BAY = 12;

interface Acc {
  edgeVol: number[]; // 每条边本帧过水体积 m^3
  edgeMass: number[][]; // [edge][dye] 对流过边质量 g
  edgeDisp: number[][]; // [edge][dye] 弥散净过边质量 g（from→to 为正）
  sorbNet: [number, number];
  sorbRelease: [number, number];
  comp: [number, number];
  scour: [number, number];
  bankFill: [number, number];
  bankDrain: [number, number];
  mouthIn: [number, number];
  mouthOut: [number, number];
  inj: [number, number];
}

function zeroAcc(edgeCount: number): Acc {
  return {
    edgeVol: new Array(edgeCount).fill(0),
    edgeMass: Array.from({ length: edgeCount }, () => [0, 0]),
    edgeDisp: Array.from({ length: edgeCount }, () => [0, 0]),
    sorbNet: [0, 0],
    sorbRelease: [0, 0],
    comp: [0, 0],
    scour: [0, 0],
    bankFill: [0, 0],
    bankDrain: [0, 0],
    mouthIn: [0, 0],
    mouthOut: [0, 0],
    inj: [0, 0],
  };
}

export function runScenario(config: DyeConfig, order: OrderKey): RunResult {
  const t0wall = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cells = buildCells();
  // 位点容量随用户参数缩放（buildCells 用默认密度）；回水湾为细颗粒沉积，吸附位更密
  for (const c of cells) {
    const bayFactor = c.kind === "bay" ? 4 : 1;
    c.smax = (c.bankWidth * c.bankDepth * c.dx) * config.siteDensity * bayFactor;
  }
  const edges = buildEdges(cells);
  const ports = buildPorts(cells, edges);
  const P = ports.length;
  const C = cells.length;
  const dt = config.dt;
  const frameDt = config.frameDt;
  const subPerFrame = Math.round(frameDt / dt);
  const totalSteps = Math.round(config.T / dt);
  const frameCount = Math.round(config.T / frameDt) + 1;

  // —— 初始水文状态：与 t=0 边界流量一致的额定水深 ——
  const qMain0 = mainHydrograph(0, config);
  const qTrib0 = tribHydrograph(0, config);
  const vc = new Array<number>(C).fill(0);
  const vb = new Array<number>(C).fill(0);
  const depth = new Array<number>(C).fill(0);
  for (const cell of cells) {
    let h: number;
    if (cell.kind === "main") h = depthFromQ(qMain0, cell);
    else if (cell.kind === "trib") h = depthFromQ(qTrib0, cell);
    else h = Math.min(depthFromQ(qMain0, cells[8 + 26]), 1.15); // 湾内初始水位与挂接主河齐平
    depth[cell.id] = h;
    vc[cell.id] = cell.width * cell.dx * h;
    const hb = Math.min(h, cell.bankDepth);
    vb[cell.id] = cell.poro * cell.bankWidth * cell.dx * hb;
  }

  const w: number[][] = [new Array(C).fill(0), new Array(C).fill(0)];
  const p: number[][] = [new Array(C).fill(0), new Array(C).fill(0)];
  const s: number[][] = [new Array(C).fill(0), new Array(C).fill(0)];
  const injected: [number, number] = [0, 0];
  const outCum: [number, number] = [0, 0];
  let outWater = 0;

  const frames: Frame[] = [];
  const budgets: BudgetRow[] = [];

  const portEdgeIndex = ports.map((pt) => pt.edge);

  function snapshot(t: number, acc: Acc | null, bayOpen: boolean, qBoundary: number): Frame {
    const portFlux: number[][] = Array.from({ length: P }, () => [0, 0]);
    const portQ: number[] = new Array(P).fill(0);
    if (acc) {
      for (let pi = 0; pi < P; pi++) {
        const ei = portEdgeIndex[pi];
        portQ[pi] = acc.edgeVol[ei] / frameDt / 3600; // m^3/s
        for (let d = 0; d < 2; d++) {
          // 净通量 = 对流 + 弥散（g/h）
          portFlux[pi][d] = (acc.edgeMass[ei][d] + acc.edgeDisp[ei][d]) / frameDt;
        }
      }
    }
    const frame: Frame = {
      t,
      depth: [...depth],
      vc: [...vc],
      vb: [...vb],
      w: [w[0].slice(), w[1].slice()],
      p: [p[0].slice(), p[1].slice()],
      s: [s[0].slice(), s[1].slice()],
      qCell: cells.map((c) => (c.kind === "bay" ? 0 : ratingQ(depth[c.id], c))),
      injected: [...injected] as [number, number],
      out: [...outCum] as [number, number],
      outWater,
      bayOpen,
      qBoundary,
      portFlux,
      portQ,
      diag: acc
        ? {
            sorbNet: [acc.sorbNet[0] / frameDt, acc.sorbNet[1] / frameDt],
            sorbRelease: [acc.sorbRelease[0] / frameDt, acc.sorbRelease[1] / frameDt],
            comp: [acc.comp[0] / frameDt, acc.comp[1] / frameDt],
            scour: [acc.scour[0] / frameDt, acc.scour[1] / frameDt],
            bankFill: [acc.bankFill[0] / frameDt, acc.bankFill[1] / frameDt],
            bankDrain: [acc.bankDrain[0] / frameDt, acc.bankDrain[1] / frameDt],
            mouthIn: [acc.mouthIn[0] / frameDt, acc.mouthIn[1] / frameDt],
            mouthOut: [acc.mouthOut[0] / frameDt, acc.mouthOut[1] / frameDt],
          }
        : {
            sorbNet: [0, 0],
            sorbRelease: [0, 0],
            comp: [0, 0],
            scour: [0, 0],
            bankFill: [0, 0],
            bankDrain: [0, 0],
            mouthIn: [0, 0],
            mouthOut: [0, 0],
          },
    };
    frames.push(frame);
    budgets.push(makeBudget(frame, cells, config));
    return frame;
  }

  snapshot(0, null, false, qMain0);

  const IB = 8 + 26; // 湾挂接主河 cell id
  const B0 = 8 + N_MAIN; // 湾首 cell id = 48

  let acc = zeroAcc(edges.length); // 当前帧组累计器，帧边界重置

  for (let step = 0; step < totalSteps; step++) {
    const t = step * dt;
    const tNext = (step + 1) * dt;
    const qMain = mainHydrograph(t, config);
    const qTrib = tribHydrograph(t, config);
    const bayOpen = t >= config.bayOpenTime;

    // —— 起始时刻派生量 ——
    const h = new Array<number>(C);
    const hb = new Array<number>(C);
    const aex = new Array<number>(C);
    const qRate = new Array<number>(C).fill(0);
    for (const c of cells) {
      h[c.id] = vc[c.id] / (c.width * c.dx);
      depth[c.id] = h[c.id];
      hb[c.id] = vb[c.id] / (c.poro * c.bankWidth * c.dx);
      aex[c.id] = 2 * c.dx * Math.min(h[c.id], c.bankDepth);
      qRate[c.id] = c.kind === "bay" ? 0 : ratingQ(h[c.id], c);
    }

    const dVc = new Array<number>(C).fill(0);
    const dVb = new Array<number>(C).fill(0);
    const dW: number[][] = [new Array(C).fill(0), new Array(C).fill(0)];
    const dP: number[][] = [new Array(C).fill(0), new Array(C).fill(0)];

    // 1) 边界清水入流 + 染料投放
    dVc[8] += qMain * 3600 * dt; // 主河上游 M0
    dVc[0] += qTrib * 3600 * dt; // 支流上游 T0
    for (let slot = 0; slot < 2; slot++) {
      const start = config.injStart[slot];
      if (t >= start && t < start + config.injDur) {
        const dye = dyeAtSlot(order, slot);
        const amt = (config.massG * dt) / config.injDur;
        dW[dye][0] += amt; // 投入支流最上游 cell
        injected[dye] += amt;
        acc.inj[dye] += amt;
      }
    }

    // 2) 重力边对流（显式、按起始状态统一结算；水与染料共用同一体积通量）
    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      const i = e.from;
      const cell = cells[i];
      const qr = ratingQ(h[i], cell);
      const vol = Math.min(vc[i], qr * 3600 * dt);
      if (vol <= 0) continue;
      acc.edgeVol[ei] += vol;
      dVc[i] -= vol;
      if (e.to >= 0) dVc[e.to] += vol;
      else outWater += vol;
      for (let d = 0; d < 2; d++) {
        const ci = vc[i] > 1e-9 ? w[d][i] / vc[i] : 0;
        const mass = vol * ci;
        acc.edgeMass[ei][d] += mass;
        dW[d][i] -= mass;
        if (e.to >= 0) dW[d][e.to] += mass;
        else outCum[d] += mass;
      }
    }

    // 3) 边界面弥散（内部边）
    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      if (e.to < 0) continue;
      const i = e.from;
      const k = e.to;
      const di = cells[i];
      const dk = cells[k];
      const D = di.kind === "trib" && dk.kind === "trib" ? D_TRIB : D_MAIN;
      const aFace = 0.5 * (di.width * h[i] + dk.width * h[k]);
      const dxAct = 0.5 * (di.dx + dk.dx);
      const kMix = (D * 3600 * aFace) / dxAct; // m^3/h
      for (let d = 0; d < 2; d++) {
        const ci = vc[i] > 1e-9 ? w[d][i] / vc[i] : 0;
        const ck = vc[k] > 1e-9 ? w[d][k] / vc[k] : 0;
        let dm = kMix * dt * (ci - ck);
        if (dm > 0) dm = Math.min(dm, Math.max(0, w[d][i] + dW[d][i]));
        else dm = -Math.min(-dm, Math.max(0, w[d][k] + dW[d][k]));
        acc.edgeDisp[ei][d] += dm;
        dW[d][i] -= dm;
        dW[d][k] += dm;
      }
    }

    // 4) 每个 cell 的岸带交换：水位驱动的水量交换 + 浓度驱动的传质
    for (const cell of cells) {
      const i = cell.id;
      const vMax = cell.poro * cell.bankWidth * cell.dx * cell.bankDepth;
      // 4a 对流性岸储交换
      const qex =
        (config.kBank * aex[i] * (h[i] - hb[i])) / cell.bankWidth; // m^3/h，正=河→岸
      let dv = qex * dt;
      if (dv > 0) dv = Math.min(dv, vMax - vb[i], vc[i] + dVc[i]);
      else dv = Math.max(dv, -vb[i]);
      if (Math.abs(dv) > 1e-12) {
        dVc[i] -= dv;
        dVb[i] += dv;
        for (let d = 0; d < 2; d++) {
          if (dv >= 0) {
            const cw = vc[i] > 1e-9 ? w[d][i] / vc[i] : 0;
            const dm = dv * cw;
            dW[d][i] -= dm;
            dP[d][i] += dm;
            acc.bankFill[d] += dm;
          } else {
            const cb = vb[i] > 1e-9 ? p[d][i] / vb[i] : 0;
            const dm = -dv * cb;
            dP[d][i] -= dm;
            dW[d][i] += dm;
            acc.bankDrain[d] += dm;
          }
        }
      }
      // 4b 扩散/传质交换（只搬染料，不搬水）：jd>0 表示河水浓度高，W→P
      const kDiffVol = config.kDiff * aex[i]; // m^3/h
      for (let d = 0; d < 2; d++) {
        const cw = vc[i] > 1e-9 ? w[d][i] / vc[i] : 0;
        const cb = vb[i] > 1e-9 ? p[d][i] / vb[i] : 0;
        const jd = kDiffVol * dt * (cw - cb);
        if (jd > 0) {
          const move = Math.min(jd, Math.max(0, w[d][i] + dW[d][i]));
          dW[d][i] -= move;
          dP[d][i] += move;
          acc.bankFill[d] += move;
        } else if (jd < 0) {
          const move = Math.min(-jd, Math.max(0, p[d][i] + dP[d][i]));
          dP[d][i] -= move;
          dW[d][i] += move;
          acc.bankDrain[d] += move;
        }
      }
    }

    // 5) 回水湾口：挖通前淤塞低导，挖通后全开（水量+染料）
    {
      const G = config.mouthG * (bayOpen ? 1 : config.mouthBlock);
      const hB = vc[B0] / (cells[B0].width * cells[B0].dx);
      const qM = G * (h[IB] - hB); // 正=主河→湾
      let dv = qM * dt;
      if (dv > 0) dv = Math.min(dv, vc[IB] + dVc[IB]);
      else dv = Math.max(dv, -(vc[B0] + dVc[B0]));
      if (Math.abs(dv) > 1e-12) {
        dVc[IB] -= dv;
        dVc[B0] += dv;
        for (let d = 0; d < 2; d++) {
          if (dv >= 0) {
            const cM = vc[IB] > 1e-9 ? w[d][IB] / vc[IB] : 0;
            const dm = dv * cM;
            dW[d][IB] -= dm;
            dW[d][B0] += dm;
            acc.mouthIn[d] += dm;
          } else {
            const cB = vc[B0] > 1e-9 ? w[d][B0] / vc[B0] : 0;
            const dm = -dv * cB;
            dW[d][B0] -= dm;
            dW[d][IB] += dm;
            acc.mouthOut[d] += dm;
          }
        }
      }
      // 湾口混合传质（挖通前淤塞，仅缓慢交换，使湾内积蓄旧染料）
      const kMd = config.mouthDiff * (bayOpen ? 1 : config.mouthDiffBlock);
      for (let d = 0; d < 2; d++) {
        const cM = vc[IB] > 1e-9 ? w[d][IB] / vc[IB] : 0;
        const cB = vc[B0] > 1e-9 ? w[d][B0] / vc[B0] : 0;
        let jd = kMd * dt * (cM - cB);
        if (jd > 0) jd = Math.min(jd, Math.max(0, w[d][IB] + dW[d][IB]));
        else jd = -Math.min(-jd, Math.max(0, w[d][B0] + dW[d][B0]));
        dW[d][IB] -= jd;
        dW[d][B0] += jd;
        if (jd >= 0) acc.mouthIn[d] += jd;
        else acc.mouthOut[d] += -jd;
      }
    }

    // 6) 湾内弥散（B0-B1-B2，仅染料）
    for (let k = 0; k < N_BAY - 1; k++) {
      const i = B0 + k;
      const j = B0 + k + 1;
      const di = cells[i];
      const dj = cells[j];
      const aFace = 0.5 * (di.width * h[i] + dj.width * h[j]);
      const dxAct = 0.5 * (di.dx + dj.dx);
      const kMix = (D_BAY * 3600 * aFace) / dxAct;
      for (let d = 0; d < 2; d++) {
        const ci = vc[i] > 1e-9 ? w[d][i] / vc[i] : 0;
        const cj = vc[j] > 1e-9 ? w[d][j] / vc[j] : 0;
        let dm = kMix * dt * (ci - cj);
        if (dm > 0) dm = Math.min(dm, Math.max(0, w[d][i] + dW[d][i]));
        else dm = -Math.min(-dm, Math.max(0, w[d][j] + dW[d][j]));
        dW[d][i] -= dm;
        dW[d][j] += dm;
      }
    }

    // 7) 结算水量/质量增量
    for (let i = 0; i < C; i++) {
      vc[i] = Math.max(0, vc[i] + dVc[i]);
      vb[i] = Math.max(0, vb[i] + dVb[i]);
      for (let d = 0; d < 2; d++) {
        w[d][i] = Math.max(0, w[d][i] + dW[d][i]);
        p[d][i] = Math.max(0, p[d][i] + dP[d][i]);
      }
    }

    // 8) 竞争 Langmuir 动力学松弛（共享位点，保守投影）
    for (const cell of cells) {
      const i = cell.id;
      const c: [number, number] = [
        vb[i] > 1e-9 ? p[0][i] / vb[i] : 0,
        vb[i] > 1e-9 ? p[1][i] / vb[i] : 0,
      ];
      const [kA, kB] = config.affinity;
      const den = 1 + kA * c[0] + kB * c[1];
      const thetaStar: [number, number] = [
        (kA * c[0]) / den,
        (kB * c[1]) / den,
      ];
      const areaFactor = aex[i] / cell.aexRef; // ≈ min(h/bankDepth,1)
      const kEff = config.kS * (0.35 + 0.65 * Math.min(1, areaFactor));
      const r = 1 - Math.exp(-kEff * dt);
      const rawDelta: [number, number] = [
        r * (cell.smax * thetaStar[0] - s[0][i]),
        r * (cell.smax * thetaStar[1] - s[1][i]),
      ];
      // 吸附量不得超过孔隙中现有染料
      const delta: [number, number] = [rawDelta[0], rawDelta[1]];
      for (let d = 0; d < 2; d++) {
        if (delta[d] > 0) delta[d] = Math.min(delta[d], p[d][i]);
      }
      // 共享位点总量约束
      const freeSites = cell.smax - s[0][i] - s[1][i];
      const posSum = Math.max(0, delta[0]) + Math.max(0, delta[1]);
      if (posSum > freeSites && posSum > 0) {
        const scale = Math.max(0, freeSites) / posSum;
        for (let d = 0; d < 2; d++) if (delta[d] > 0) delta[d] *= scale;
      }
      for (let d = 0; d < 2; d++) {
        s[d][i] += delta[d];
        p[d][i] -= delta[d];
        acc.sorbNet[d] += delta[d];
        if (delta[d] < 0) acc.sorbRelease[d] += -delta[d];
      }
    }

    // 8b) 竞争置换：高亲和染料 B 占据共享位点时，把已吸附的低亲和旧染料 A 直接挤回河水
    if (config.compK > 0) {
      for (const cell of cells) {
        const i = cell.id;
        const cA = vb[i] > 1e-9 ? p[0][i] / vb[i] : 0;
        const cB = vb[i] > 1e-9 ? p[1][i] / vb[i] : 0;
        const [kA, kB] = config.affinity;
        const drive = (kB * cB) / (1 + kA * cA + kB * cB); // B 的竞争占据势
        const j = Math.min(s[0][i], config.compK * drive * s[0][i] * dt);
        if (j > 0) {
          s[0][i] -= j;
          w[0][i] += j; // 被置换的旧染料直接回到河流水相
          acc.comp[0] += j;
        }
      }
    }

    // 9) 高流量冲刷：干湿脉冲期间剪应力把岸面吸附态染料直接冲回河水
    if (config.scourK > 0) {
      for (const cell of cells) {
        if (cell.kind === "bay" || qRate[cell.id] <= 0) continue;
        const i = cell.id;
        const qRef = cell.kind === "trib" ? config.tribBase : config.qBase;
        const shear = Math.max(0, qRate[i] / qRef - 1);
        if (shear <= 0) continue;
        const af = Math.min(1, aex[i] / cell.aexRef); // 真实交换面积比例
        const rate = config.scourK * shear * af;
        for (let d = 0; d < 2; d++) {
          const j = Math.min(s[d][i], rate * s[d][i] * dt);
          if (j > 0) {
            s[d][i] -= j;
            w[d][i] += j;
            acc.scour[d] += j;
          }
        }
      }
    }

    // 10) 挖通回水湾的疏浚扰动：湾内沉积岸土中吸附的旧染料在开挖后数小时内
    //     被扰动释放到湾水（质量仍来自挖通时刻的实际存量，不新增、不重置）
    if (config.bayDigK > 0 && t >= config.bayOpenTime && t < config.bayOpenTime + 14) {
      const elapsed = t - config.bayOpenTime;
      const env = Math.exp(-elapsed / 4);
      for (const cell of cells) {
        if (cell.kind !== "bay") continue;
        const i = cell.id;
        const rate = config.bayDigK * env;
        for (let d = 0; d < 2; d++) {
          const j = Math.min(s[d][i], rate * s[d][i] * dt);
          if (j > 0) {
            s[d][i] -= j;
            w[d][i] += j;
            acc.sorbRelease[d] += j;
          }
        }
      }
    }

    // 帧边界记录
    if ((step + 1) % subPerFrame === 0) {
      snapshot(tNext, acc, tNext >= config.bayOpenTime, mainHydrograph(tNext, config));
      acc = zeroAcc(edges.length);
    }
  }

  // —— 最终收支核对 ——
  const finalBudget = budgets[budgets.length - 1];
  let maxErr = 0;
  for (const b of budgets) {
    for (let d = 0; d < 2; d++) maxErr = Math.max(maxErr, Math.abs(b.residual[d]));
  }

  const wallMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0wall;

  return {
    order,
    config,
    dyes: DYES,
    cells,
    ports,
    edges,
    edgeCount: edges.length,
    frames,
    budget: budgets,
    finalBudget,
    wallMs,
    maxResidualG: maxErr,
  };
}

function makeBudget(frame: Frame, cells: Cell[], config: DyeConfig): BudgetRow {
  const water: [number, number] = [0, 0];
  const pore: [number, number] = [0, 0];
  const adsorbed: [number, number] = [0, 0];
  let sitesA = 0;
  let sitesB = 0;
  let sitesFree = 0;
  for (const c of cells) {
    for (let d = 0; d < 2; d++) {
      water[d] += frame.w[d][c.id];
      pore[d] += frame.p[d][c.id];
      adsorbed[d] += frame.s[d][c.id];
    }
    sitesA += frame.s[0][c.id];
    sitesB += frame.s[1][c.id];
    sitesFree += Math.max(0, c.smax - frame.s[0][c.id] - frame.s[1][c.id]);
  }
  const injected = frame.injected;
  const out = frame.out;
  const residual: [number, number] = [
    injected[0] - water[0] - pore[0] - adsorbed[0] - out[0],
    injected[1] - water[1] - pore[1] - adsorbed[1] - out[1],
  ];
  const residualPct: [number, number] = [
    injected[0] > 0 ? (residual[0] / config.massG) * 100 : 0,
    injected[1] > 0 ? (residual[1] / config.massG) * 100 : 0,
  ];
  return {
    t: frame.t,
    injected,
    water,
    pore,
    adsorbed,
    out,
    residual,
    residualPct,
    sitesFree,
    sitesA,
    sitesB,
  };
}
