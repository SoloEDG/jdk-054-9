import { runScenario } from "../src/dye/model/engine";
import { DEFAULT_CONFIG, mainHydrograph } from "../src/dye/model/config";

const run = runScenario({ ...DEFAULT_CONFIG }, "AB");
const pi = run.ports.findIndex((p) => p.id === "outlet");
for (const t of [0, 0.25, 5, 10, 14.75, 15, 15.25, 16, 20, 27, 30, 38, 39.5]) {
  const k = Math.round(t / 0.25);
  const f = run.frames[k];
  console.log(
    `t=${f.t.toFixed(2)} boundaryQ=${f.qBoundary.toFixed(3)} hydroAtT=${mainHydrograph(f.t, DEFAULT_CONFIG).toFixed(3)} portQ_outlet=${f.portQ[pi].toFixed(3)} qCellM47=${f.qCell[47].toFixed(3)} depthM47=${f.depth[47].toFixed(3)}`,
  );
}
// 水量平衡：边界入流累计 vs 出口水量 + 存量变化
let boundaryIn = 0;
for (let k = 1; k < run.frames.length; k++) {
  boundaryIn += run.frames[k].qBoundary * 3600 * 0.25; // 近似
}
const fEnd = run.frames[run.frames.length - 1];
const storedWater = run.frames[0].vc.reduce((a, b) => a + b, 0);
const endStored = fEnd.vc.reduce((a, b) => a + b, 0) + fEnd.vb.reduce((a, b) => a + b, 0);
console.log("outWater cumulative m3:", fEnd.outWater.toFixed(0));
console.log("end channel+bank stored m3:", endStored.toFixed(0), " initial:", storedWater.toFixed(0));
