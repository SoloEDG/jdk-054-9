/* 数值调参/自检脚本（不参与前端构建）：
 * npx esbuild scripts/tune.ts --bundle --format=esm --outfile=/tmp/tune.mjs && node /tmp/tune.mjs
 */
import { runScenario } from "../src/dye/model/engine";
import { DEFAULT_CONFIG } from "../src/dye/model/config";
import { collectKeyPeaks, getPortPeaks, integrateWindow } from "../src/dye/model/analyze";
import type { DyeConfig, OrderKey } from "../src/dye/model/types";

function runOne(cfg: DyeConfig, order: OrderKey) {
  const run = runScenario(cfg, order);
  console.log(`\n================ 方案 ${order}  wall ${run.wallMs.toFixed(0)}ms  maxResid ${run.maxResidualG.toExponential(1)}g ================`);
  const fb = run.finalBudget;
  for (let d = 0; d < 2; d++) {
    const n = d === 0 ? "A低K" : "B高K";
    console.log(
      `${n}: 水 ${(fb.water[d] / 1000).toFixed(2)}kg 孔 ${(fb.pore[d] / 1000).toFixed(2)} 吸 ${(fb.adsorbed[d] / 1000).toFixed(2)} 出口 ${(fb.out[d] / 1000).toFixed(3)} (${(100 * fb.out[d] / cfg.massG).toFixed(1)}%)`,
    );
  }
  for (const portId of ["bayOut", "outlet"]) {
    const peaks = getPortPeaks(run, portId);
    console.log(`-- ${portId} 峰（含归因）--`);
    for (const p of peaks) {
      console.log(
        `  t=${p.t.toFixed(1).padStart(5)} ${p.dye === 0 ? "A" : "B"} F=${p.flux.toFixed(6) === 0 ? 0 : p.flux.toFixed(0).padStart(6)} g/h C=${p.conc.toFixed(3).padStart(6)} 【${p.causeLabel}】conf=${p.confidence} winM=${(p.windowMassG / 1000).toFixed(2)}kg`,
      );
    }
  }
  console.log("-- 尾峰档案 --");
  for (const p of collectKeyPeaks(run)) {
    console.log(`  [${p.portId}] t=${p.t.toFixed(1)} ${p.dye === 0 ? "A" : "B"} ${p.causeLabel} F=${p.flux.toFixed(0)}`);
  }
  for (const [name, t0, t1] of [
    ["首峰0-16", 0, 16],
    ["竞争16-30", 16, 30],
    ["冲刷32-50", 32, 50],
    ["湾52-78", 52, 78],
    ["长尾70-96", 70, 96],
  ] as const) {
    const a = integrateWindow(run, "outlet", 0, t0, t1).massG / 1000;
    const b = integrateWindow(run, "outlet", 1, t0, t1).massG / 1000;
    const ba = integrateWindow(run, "bayOut", 0, t0, t1).massG / 1000;
    const bb = integrateWindow(run, "bayOut", 1, t0, t1).massG / 1000;
    console.log(`窗口 ${name}: 出口 A=${a.toFixed(2)} B=${b.toFixed(2)} | 湾下 A=${ba.toFixed(2)} B=${bb.toFixed(2)} kg`);
  }
  // 关键时点岸土存量
  for (const tt of [10, 16, 20, 24, 30, 38, 44, 50, 56, 62, 70]) {
    const f = run.frames[Math.round(tt / cfg.frameDt)];
    const sA = f.s[0].reduce((a, b) => a + b, 0) / 1000;
    const sB = f.s[1].reduce((a, b) => a + b, 0) / 1000;
    const pA = f.p[0].reduce((a, b) => a + b, 0) / 1000;
    const pB = f.p[1].reduce((a, b) => a + b, 0) / 1000;
    const bayA = run.cells.filter((c) => c.kind === "bay").reduce((a, c) => a + f.w[0][c.id] + f.s[0][c.id] + f.p[0][c.id], 0) / 1000;
    const bayB = run.cells.filter((c) => c.kind === "bay").reduce((a, c) => a + f.w[1][c.id] + f.s[1][c.id] + f.p[1][c.id], 0) / 1000;
    console.log(`  t=${tt} 岸吸 A=${sA.toFixed(2)} B=${sB.toFixed(2)} 孔 A=${pA.toFixed(2)} B=${pB.toFixed(2)} | 湾内总 A=${bayA.toFixed(3)} B=${bayB.toFixed(3)} kg`);
  }
}

const variant = (process.env.VARIANT ?? "default") as string;
const cfg: DyeConfig = { ...DEFAULT_CONFIG };
if (variant === "strong") {
  cfg.kDiff = 2.0;
  cfg.kS = 3.2;
  cfg.siteDensity = 8;
  cfg.scourK = 0.03;
  cfg.mouthDiff = 1400;
  cfg.mouthG = 3200;
}
for (const order of ["AB", "BA"] as OrderKey[]) runOne(cfg, order);
