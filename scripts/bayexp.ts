/* 回水湾事件参数实验 */
import { runScenario } from "../src/dye/model/engine";
import { DEFAULT_CONFIG } from "../src/dye/model/config";
import { getPortPeaks } from "../src/dye/model/analyze";
import type { DyeConfig } from "../src/dye/model/types";

const combos: Array<{ name: string; patch: Partial<DyeConfig> }> = [
  { name: "open-24", patch: { bayOpenTime: 24, mouthDiffBlock: 0.35, mouthBlock: 0.08, bayDigK: 1.5 } },
  { name: "open-27", patch: { bayOpenTime: 27, mouthDiffBlock: 0.35, mouthBlock: 0.08, bayDigK: 1.5 } },
  { name: "open-30", patch: { bayOpenTime: 30, mouthDiffBlock: 0.3, mouthBlock: 0.1, bayDigK: 1.5 } },
];

for (const c of combos) {
  const cfg: DyeConfig = { ...DEFAULT_CONFIG, ...c.patch };
  for (const order of ["AB", "BA"] as const) {
    const run = runScenario(cfg, order);
    const kOpen = Math.round(cfg.bayOpenTime / cfg.frameDt);
    const fOpen = run.frames[kOpen];
    const bayCells = run.cells.filter((x) => x.kind === "bay");
    const bayStock = (d: 0 | 1) =>
      bayCells.reduce((a, cell) => a + fOpen.w[d][cell.id] + fOpen.p[d][cell.id] + fOpen.s[d][cell.id], 0);
    const peaksBo = getPortPeaks(run, "bayOut").filter((p) => p.t >= cfg.bayOpenTime - 1);
    const peaksOut = getPortPeaks(run, "outlet").filter((p) => p.t >= cfg.bayOpenTime - 1);
    const fmt = (ps: typeof peaksBo) =>
      ps.map((p) => `${p.t.toFixed(1)}h${p.dye === 0 ? "A" : "B"}/${p.causeLabel}/${p.flux.toFixed(0)}`).join(" ") || "无";
    console.log(
      `[${c.name} ${order}] tOpen=${cfg.bayOpenTime} 湾存量@开 A=${(bayStock(0) / 1000).toFixed(3)} B=${(bayStock(1) / 1000).toFixed(3)}kg`,
    );
    console.log(`   bayOut 事件峰: ${fmt(peaksBo)}`);
    console.log(`   outlet 事件峰: ${fmt(peaksOut)}`);
  }
}
