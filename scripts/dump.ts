/* 逐小时导出出口曲线与过程通量，用于调峰形。
 * npx esbuild scripts/dump.ts --bundle --format=esm --outfile=/tmp/dump.mjs && node /tmp/dump.mjs
 */
import { runScenario } from "../src/dye/model/engine";
import { DEFAULT_CONFIG } from "../src/dye/model/config";
import type { DyeConfig, OrderKey } from "../src/dye/model/types";

const variant = process.env.V ?? "default";
const cfg: DyeConfig = { ...DEFAULT_CONFIG };
if (variant === "v4") Object.assign(cfg, { kDiff: 2.2, kS: 2.8, siteDensity: 0.6, mouthDiff: 1000, mouthG: 2600, mouthBlock: 0.2 });
if (variant === "sharp")
  Object.assign(cfg, {
    kDiff: 2.6, kS: 4.0, siteDensity: 0.5, scourK: 0.05,
    mouthDiff: 1200, mouthG: 3000, mouthBlock: 0.2,
    wetCenter: 30, wetUp: 3.2, wetDown: 5.5, wetAmp: 22, bayOpenTime: 48,
  });

const order = (process.env.O ?? "AB") as OrderKey;
const run = runScenario(cfg, order);
const pi = run.ports.findIndex((p) => p.id === "outlet");
console.log(`variant=${variant} order=${order}  t | F_A F_B (g/h) | C_A C_B (mg/L) | relA relB scourA scourB drainA drainB mouthA mouthB | Q`);
for (let k = 0; k < run.frames.length; k += 4) {
  const f = run.frames[k];
  const qh = f.portQ[pi] * 3600;
  const cA = qh > 0 ? f.portFlux[pi][0] / qh : 0;
  const cB = qh > 0 ? f.portFlux[pi][1] / qh : 0;
  const d = f.diag;
  console.log(
    `${f.t.toFixed(1).padStart(4)} | ${f.portFlux[pi][0].toFixed(0).padStart(6)} ${f.portFlux[pi][1].toFixed(0).padStart(6)} | ${cA.toFixed(3)} ${cB.toFixed(3)} | ` +
      `${d.sorbRelease[0].toFixed(0).padStart(5)} ${d.sorbRelease[1].toFixed(0).padStart(5)} ${d.scour[0].toFixed(0).padStart(5)} ${d.scour[1].toFixed(0).padStart(5)} ` +
      `${d.bankDrain[0].toFixed(0).padStart(5)} ${d.bankDrain[1].toFixed(0).padStart(5)} ${d.mouthOut[0].toFixed(0).padStart(5)} ${d.mouthOut[1].toFixed(0).padStart(5)} | ${f.qBoundary.toFixed(1)}`,
  );
}
