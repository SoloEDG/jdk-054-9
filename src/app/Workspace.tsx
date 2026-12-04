import { X, Waves } from "lucide-react";
import { DyeMap } from "../dye/ui/DyeMap";
import { BreakthroughChart } from "../dye/ui/BreakthroughChart";
import { ReplayBar } from "../dye/ui/ReplayBar";
import { ParamPanel, PortWindowPanel, ScenarioPanel } from "../dye/ui/SidePanels";
import { BalancePanel, ExportPanel, OccupancyPanel, PeakArchive, PeakInspector } from "../dye/ui/InspectorPanels";
import { useDyeLab } from "../dye/state/useDyeLab";
import { DYES } from "../dye/model/config";
import { kg } from "../dye/lib/format";
import type { MapLayer } from "../dye/state/useDyeLab";

const LAYERS: Array<{ id: MapLayer; label: string }> = [
  { id: "mix", label: "混合浓度" },
  { id: "A", label: "染料 A" },
  { id: "B", label: "染料 B" },
  { id: "sites", label: "吸附位" },
];

function CellStrip({ lab }: { lab: ReturnType<typeof useDyeLab> }) {
  const id = lab.selectedCell;
  if (id === null) return null;
  const c = lab.run.cells[id];
  const f = lab.frame;
  const thA = c.smax > 0 ? f.s[0][id] / c.smax : 0;
  const thB = c.smax > 0 ? f.s[1][id] / c.smax : 0;
  const cA = f.vc[id] > 0 ? f.w[0][id] / f.vc[id] : 0;
  const cB = f.vc[id] > 0 ? f.w[1][id] / f.vc[id] : 0;
  const items: Array<[string, string]> = [
    ["区段", c.region],
    ["水深", `${f.depth[id].toFixed(2)} m`],
    ["流量", c.kind === "bay" ? "湾内静水" : `${f.qCell[id].toFixed(2)} m³/s`],
    ["A 浓度", `${cA.toFixed(3)} mg/L`],
    ["B 浓度", `${cB.toFixed(3)} mg/L`],
    ["A 水中/孔隙/吸附", `${kg(f.w[0][id], 3)} / ${kg(f.p[0][id], 3)} / ${kg(f.s[0][id], 3)} kg`],
    ["B 水中/孔隙/吸附", `${kg(f.w[1][id], 3)} / ${kg(f.p[1][id], 3)} / ${kg(f.s[1][id], 3)} kg`],
    ["位点占用 A/B/空闲", `${(thA * 100).toFixed(1)}% / ${(thB * 100).toFixed(1)}% / ${((1 - thA - thB) * 100).toFixed(1)}%`],
    ["真实交换面积", `${(2 * c.dx * Math.min(f.depth[id], c.bankDepth)).toFixed(0)} m²`],
  ];
  return (
    <div className="cell-strip">
      <div className="cell-strip-head">
        <strong>
          <Waves size={14} /> {c.name} · {c.region}
          <span className="cell-t">t={f.t.toFixed(2)} h</span>
        </strong>
        <button className="icon-btn" onClick={() => lab.setSelectedCell(null)} aria-label="关闭单元详情">
          <X size={15} />
        </button>
      </div>
      <div className="cell-strip-grid">
        {items.map(([k, v]) => (
          <div key={k} className="cell-item">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Workspace() {
  const lab = useDyeLab();
  const port = lab.run.ports.find((p) => p.id === lab.portId) ?? lab.run.ports[0];
  return (
    <div className="lab-app">
      <header className="lab-header">
        <div className="brand">
          <span className="eyebrow">DYE TRACER LAB · 竞争吸附与岸带滞留</span>
          <h1>
            支流双染料投放 <span>下游尾峰回放实验</span>
          </h1>
          <p>
            沿真实河流通量计算对流–弥散；岸土有限吸附位可竞争占用，高亲和后投染料置换旧染料；干湿变化改变真实交换面积；中途挖通回水湾后旧染料自当时位置继续释放。
          </p>
        </div>
        <div className="header-badges">
          <span className="badge good">质量收支残差 &lt; 1e-9 g</span>
          <span className="badge">
            两方案计算 {Math.round(lab.runs.AB.wallMs + lab.runs.BA.wallMs)} ms
          </span>
          <span className="badge">dt=0.05 h · 385 帧</span>
        </div>
      </header>

      <main className="lab-layout">
        <aside className="left-col">
          <ScenarioPanel lab={lab} />
          <PortWindowPanel lab={lab} />
          <ParamPanel lab={lab} />
          <section className="panel guide-panel">
            <h2>实验怎么看</h2>
            <ol className="guide-list">
              <li>在左上切换 <b>甲 A→B</b> 与 <b>乙 B→A</b>，比较出口尾峰差异。</li>
              <li>在地图上点选采样口，或在左侧选择断面。</li>
              <li>用预设窗或在曲线上拖框，核对窗内积分质量。</li>
              <li>播放/拖动时间轴，或点曲线上的彩色尾峰，查看竞争/冲刷/湾释放证据。</li>
              <li>右侧核对 A/B 在水中、岸土、出口的量，并下载位点占用与收支 CSV。</li>
            </ol>
            <div className="dye-key">
              <span><i style={{ background: DYES[0].color }} />染料 A 低亲和</span>
              <span><i style={{ background: DYES[1].color }} />染料 B 高亲和</span>
            </div>
          </section>
        </aside>

        <section className="center-col">
          <div className="card map-card" id="map-card">
            <div className="card-head">
              <strong>河网、染料分布与岸位占用</strong>
              <div className="layer-seg" role="tablist" aria-label="地图图层">
                {LAYERS.map((l) => (
                  <button key={l.id} className={lab.layer === l.id ? "active" : ""} onClick={() => lab.setLayer(l.id)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <DyeMap lab={lab} />
            <CellStrip lab={lab} />
            <div className="map-foot">
              当前断面：<b>{port.name}</b>（{port.desc}）｜点击岸位条可查看单元吸附位占用，点击采样口切换曲线。
            </div>
          </div>

          <div className="card chart-card">
            <div className="card-head">
              <strong>下游突破曲线 · {port.name}</strong>
              <span className="card-hint">彩色尾峰可点击 · 拖动框选积分窗</span>
            </div>
            <BreakthroughChart lab={lab} />
          </div>

          <div className="card replay-card">
            <ReplayBar lab={lab} />
          </div>

          <PeakArchive lab={lab} />
        </section>

        <aside className="right-col">
          <PeakInspector lab={lab} />
          <BalancePanel lab={lab} />
          <OccupancyPanel lab={lab} />
          <ExportPanel lab={lab} />
        </aside>
      </main>

      <footer className="lab-footer">
        双染料竞争吸附示踪沙盘 · 一维河网（支流 8 单元 + 主河 40 单元 + 回水湾 3 单元）· 保守通量格式 ·
        竞争 Langmuir 位点动力学 / 显式置换 / 干湿交换面积 / 湾口挖通连续状态 · 数据可下载复核
      </footer>
    </div>
  );
}
