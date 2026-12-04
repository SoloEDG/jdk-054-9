/* 细查竞争窗与湾窗的出口曲线/过程通量 */
import { runScenario } from "../src/dye/model/engine";
import { DEFAULT_CONFIG } from "../src/dye/model/config";
import type { OrderKey } from "../src/dye/model/types";

const order = (process.env.O ?? "AB") as OrderKey;
const cfg = { ...DEFAULT_CONFIG };
const run = runScenario(cfg, order);
const pi = run.ports.findIndex((p) => p.id === "outlet");
const pib = run.ports.findIndex((p) => p.id === "bayOut");
const lo = Number(process.env.LO ?? 12);
const hi = Number(process.env.HI ?? 32);
const step = Number(process.env.STEP ?? 2); // frames (0.5h)
console.log(`order=${order} ${lo}-${hi}h`);
console.log(" t   F_Aout F_Bout | F_Abay F_Bbay | compA compB | scourA scourB | mouthOutA mouthOutB | cAout");
for (let k = Math.round(lo / 0.25); k <= Math.round(hi / 0.25); k += step) {
  const f = run.frames[k];
  const qh = f.portQ[pi] * 3600;
  console.log(
    `${f.t.toFixed(1).padStart(5)} ${f.portFlux[pi][0].toFixed(0).padStart(7)} ${f.portFlux[pi][1].toFixed(0).padStart(7)} | ` +
      `${f.portFlux[pib][0].toFixed(0).padStart(7)} ${f.portFlux[pib][1].toFixed(0).padStart(7)} | ` +
      `${f.diag.comp[0].toFixed(0).padStart(6)} ${f.diag.comp[1].toFixed(0).padStart(6)} | ` +
      `${f.diag.scour[0].toFixed(0).padStart(6)} ${f.diag.scour[1].toFixed(0).padStart(6)} | ` +
      `${f.diag.mouthOut[0].toFixed(0).padStart(7)} ${f.diag.mouthOut[1].toFixed(0).padStart(7)} | ` +
      `${(qh > 0 ? f.portFlux[pi][0] / qh : 0).toFixed(4)}`,
  );
}
// 湾窗
console.log(`\n bay window 50-78`);
for (let k = Math.round(50 / 0.25); k <= Math.round(78 / 0.25); k += 4) {
  const f = run.frames[k];
  console.log(
    `t=${f.t.toFixed(1).padStart(5)} F_Aout=${f.portFlux[pi][0].toFixed(0).padStart(6)} F_Bout=${f.portFlux[pi][1].toFixed(0).padStart(6)} | mouthOut A=${f.diag.mouthOut[0].toFixed(0).padStart(5)} B=${f.diag.mouthOut[1].toFixed(0).padStart(5)} | bayW A=${(f.w[0].slice(48).reduce((a, v, i) => (i >= 0 ? a + v : a), 0)).toFixed(0)}`,
  );
}
