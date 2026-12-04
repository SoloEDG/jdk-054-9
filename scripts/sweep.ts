/* 参数扫描：找出能产生清晰“竞争尾峰/冲刷峰/湾峰”且次序相反的参数组。
 * npx esbuild scripts/sweep.ts --bundle --format=esm --outfile=/tmp/sweep.mjs && node /tmp/sweep.mjs
 */
import { runScenario } from "../src/dye/model/engine";
import { DEFAULT_CONFIG } from "../src/dye/model/config";
import { getPortPeaks, integrateWindow } from "../src/dye/model/analyze";
import type { DyeConfig, OrderKey } from "../src/dye/model/types";

const causeShortMap: Record<string, string> = {
  advection: "主",
  competition: "竞",
  scour: "冲",
  bay: "湾",
  sorption: "解",
};

function summarizePatched(cfg: DyeConfig, order: OrderKey) {
  const run = runScenario(cfg, order);
  const peaks = getPortPeaks(run, "outlet");
  const pstr = peaks
    .map((p) => `${p.t.toFixed(0)}h/${p.dye === 0 ? "A" : "B"}/${causeShortMap[p.cause]}/${p.flux.toFixed(0)}`)
    .join(" ");
  const w = (t0: number, t1: number, port = "outlet") =>
    [0, 1].map((d) => integrateWindow(run, port, d as 0 | 1, t0, t1).massG / 1000);
  const comp = w(12, 28);
  const scour = w(24, 46);
  const bay = w(46, 74);
  const tail60 = w(60, 96);
  const bayPeaks = getPortPeaks(run, "bayOut").filter((p) => p.cause === "bay");
  const bayPeakStr = bayPeaks.map((p) => `${p.t.toFixed(1)}h${p.dye === 0 ? "A" : "B"}:${p.flux.toFixed(0)}`).join(",");
  const f12 = run.frames[Math.round(12 / cfg.frameDt)];
  const contactIds = run.cells.filter((c) => c.kind === "trib" || c.id <= 8 + 18).map((c) => c.id);
  const occA = contactIds.reduce((a, i) => a + f12.s[0][i], 0);
  const occB = contactIds.reduce((a, i) => a + f12.s[1][i], 0);
  const cap = contactIds.reduce((a, i) => a + run.cells[i].smax, 0);
  console.log(
    `[${order}] dens=${cfg.siteDensity} kD=${cfg.kDiff} kS=${cfg.kS} sc=${cfg.scourK} mD=${cfg.mouthDiff} | 接触区位点 A=${(occA / 1000).toFixed(2)} B=${(occB / 1000).toFixed(2)} cap=${(cap / 1000).toFixed(1)}kg occ=${(100 * ((occA + occB) / cap)).toFixed(0)}%`,
  );
  console.log(`   peaks: ${pstr || "(无)"}`);
  console.log(`   bayPeaks: ${bayPeakStr || "无"}`);
  console.log(`   kg 竞[${comp[0].toFixed(2)},${comp[1].toFixed(2)}] 冲[${scour[0].toFixed(2)},${scour[1].toFixed(2)}] 湾[${bay[0].toFixed(2)},${bay[1].toFixed(2)}] 尾[${tail60[0].toFixed(2)},${tail60[1].toFixed(2)}]`);
}

const variants: Array<{ name: string; patch: Partial<DyeConfig> }> = [
  { name: "v0-current", patch: {} },
  { name: "v1-strong-exchange", patch: { kDiff: 3.0, kS: 3.0, siteDensity: 2.0 } },
  { name: "v2-limited-sites", patch: { kDiff: 3.0, kS: 3.0, siteDensity: 0.35 } },
  {
    name: "v3-limited+bay",
    patch: { kDiff: 3.2, kS: 3.4, siteDensity: 0.28, scourK: 0.025, mouthDiff: 1200, mouthG: 3000, mouthBlock: 0.22 },
  },
  {
    name: "v4-balanced",
    patch: { kDiff: 2.2, kS: 2.8, siteDensity: 0.6, scourK: 0.02, mouthDiff: 1000, mouthG: 2600, mouthBlock: 0.2 },
  },
];

for (const v of variants) {
  console.log(`\n########## ${v.name} ##########`);
  const cfg: DyeConfig = { ...DEFAULT_CONFIG, ...v.patch };
  for (const order of ["AB", "BA"] as OrderKey[]) summarizePatched(cfg, order);
}
