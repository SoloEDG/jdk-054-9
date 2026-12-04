import { getPortPeaks, integrateWindow } from "../model/analyze";
import type { DyeConfig, OrderKey, Peak, RunResult } from "../model/types";
import { stamp } from "./format";

export function downloadText(filename: string, content: string, mime = "text/csv;charset=utf-8", bom = true): void {
  const blob = new Blob([bom ? "﻿" + content : content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: Array<Array<string | number | boolean>>): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

/** 吸附位占用时间序列（两种次序、每个帧、每个岸土 cell） */
export function occupancyCsv(runs: Record<OrderKey, RunResult>): string {
  const header = [
    "scenario", "order", "time_h", "cell_id", "region", "cell_name", "along_km",
    "kind", "depth_m", "exchange_area_m2", "theta_A", "theta_B", "theta_free",
    "site_capacity_g", "ads_A_g", "ads_B_g", "pore_A_g", "pore_B_g", "bay_open",
  ];
  const rows: Array<Array<string | number | boolean>> = [header];
  for (const order of ["AB", "BA"] as OrderKey[]) {
    const run = runs[order];
    run.frames.forEach((f, k) => {
      for (const c of run.cells) {
        const sA = f.s[0][c.id];
        const sB = f.s[1][c.id];
        const thetaA = c.smax > 0 ? sA / c.smax : 0;
        const thetaB = c.smax > 0 ? sB / c.smax : 0;
        rows.push([
          order === "AB" ? "先A低亲和后B高亲和" : "先B高亲和后A低亲和",
          order,
          f.t.toFixed(2),
          c.id,
          c.region,
          c.name,
          c.alongKm.toFixed(3),
          c.kind,
          f.depth[c.id].toFixed(3),
          2 * c.dx * Math.min(f.depth[c.id], c.bankDepth),
          thetaA.toFixed(5),
          thetaB.toFixed(5),
          Math.max(0, 1 - thetaA - thetaB).toFixed(5),
          c.smax.toFixed(1),
          sA.toFixed(3),
          sB.toFixed(3),
          f.p[0][c.id].toFixed(3),
          f.p[1][c.id].toFixed(3),
          f.bayOpen ? 1 : 0,
        ]);
      }
      void k;
    });
  }
  return toCsv(rows);
}

/** 共同质量收支时间序列（两种次序、每个帧） */
export function budgetCsv(runs: Record<OrderKey, RunResult>): string {
  const header = [
    "scenario", "order", "time_h", "q_main_m3s",
    "injected_A_g", "injected_B_g",
    "water_A_g", "water_B_g", "pore_A_g", "pore_B_g",
    "adsorbed_A_g", "adsorbed_B_g", "outlet_A_g", "outlet_B_g",
    "residual_A_g", "residual_B_g", "residual_A_pct_of_injection", "residual_B_pct_of_injection",
    "sites_A_g", "sites_B_g", "sites_free_g",
  ];
  const rows: Array<Array<string | number | boolean>> = [header];
  for (const order of ["AB", "BA"] as OrderKey[]) {
    const run = runs[order];
    for (const b of run.budget) {
      rows.push([
        order === "AB" ? "先A低亲和后B高亲和" : "先B高亲和后A低亲和",
        order,
        b.t.toFixed(2),
        run.frames[Math.round(b.t / run.config.frameDt)].qBoundary.toFixed(3),
        b.injected[0].toFixed(2),
        b.injected[1].toFixed(2),
        b.water[0].toFixed(3),
        b.water[1].toFixed(3),
        b.pore[0].toFixed(3),
        b.pore[1].toFixed(3),
        b.adsorbed[0].toFixed(3),
        b.adsorbed[1].toFixed(3),
        b.out[0].toFixed(3),
        b.out[1].toFixed(3),
        b.residual[0].toExponential(3),
        b.residual[1].toExponential(3),
        b.residualPct[0].toExponential(3),
        b.residualPct[1].toExponential(3),
        b.sitesA.toFixed(2),
        b.sitesB.toFixed(2),
        b.sitesFree.toFixed(2),
      ]);
    }
  }
  return toCsv(rows);
}

/** 选定断面的下游曲线 CSV（可带积分窗） */
export function curveCsv(run: RunResult, portId: string, t0 = 0, t1 = run.config.T): string {
  const pi = run.ports.findIndex((p) => p.id === portId);
  const header = ["time_h", "port", "Q_m3s", "C_A_mgL", "C_B_mgL", "flux_A_gph", "flux_B_gph"];
  const rows: Array<Array<string | number | boolean>> = [header];
  for (const f of run.frames) {
    if (f.t < t0 - 1e-6 || f.t > t1 + 1e-6) continue;
    const qh = f.portQ[pi] * 3600;
    rows.push([
      f.t.toFixed(2),
      run.ports[pi].name,
      f.portQ[pi].toFixed(4),
      (qh > 1e-9 ? f.portFlux[pi][0] / qh : 0).toFixed(5),
      (qh > 1e-9 ? f.portFlux[pi][1] / qh : 0).toFixed(5),
      f.portFlux[pi][0].toFixed(3),
      f.portFlux[pi][1].toFixed(3),
    ]);
  }
  return toCsv(rows);
}

export interface BundleWindow {
  portId: string;
  t0: number;
  t1: number;
}

/** 实验数据包：参数 + 两方案终账 + 尾峰档案 + 窗口积分 */
export function bundleJson(
  config: DyeConfig,
  runs: Record<OrderKey, RunResult>,
  window: BundleWindow,
): string {
  const scenarios: Record<string, unknown> = {};
  for (const order of ["AB", "BA"] as OrderKey[]) {
    const run = runs[order];
    const b = run.finalBudget;
    const windowTable = run.ports.map((p) => ({
      portId: p.id,
      portName: p.name,
      window: { t0: window.t0, t1: window.t1 },
      A: integrateWindow(run, p.id, 0, window.t0, window.t1),
      B: integrateWindow(run, p.id, 1, window.t0, window.t1),
    }));
    scenarios[order] = {
      injectionOrder: order === "AB" ? "t1=染料A(低亲和) → t2=染料B(高亲和)" : "t1=染料B(高亲和) → t2=染料A(低亲和)",
      wallMs: Math.round(run.wallMs),
      maxResidualG: run.maxResidualG,
      finalBudget: {
        injected_g: b.injected,
        water_g: b.water,
        pore_g: b.pore,
        adsorbed_g: b.adsorbed,
        outlet_g: b.out,
        residual_g: b.residual,
        sitesOccupiedA_g: b.sitesA,
        sitesOccupiedB_g: b.sitesB,
        sitesFree_g: b.sitesFree,
      },
      tailPeaks: run.ports.flatMap((p) =>
        getPortPeaks(run, p.id).filter((pk: Peak) => pk.cause !== "advection"),
      ),
      windowIntegrals: windowTable,
    };
  }
  return JSON.stringify(
    {
      app: "双染料竞争吸附·支流示踪回放实验",
      version: 1,
      exportedAt: new Date().toISOString(),
      units: { time: "h", mass: "g", concentration: "mg/L (=g/m3)", discharge: "m3/s" },
      config,
      selectedWindow: window,
      scenarios,
      notes:
        "质量收支：注入 = 河水存量 + 岸土孔隙水 + 岸土吸附 + 域出口累计 + 残差；吸附位为 A/B 共享有限池，竞争 Langmuir 动力学 + 显式置换；回水湾在 bayOpenTime 挖通，状态连续。",
    },
    null,
    2,
  );
}

export function fileStamp(): string {
  return stamp();
}
