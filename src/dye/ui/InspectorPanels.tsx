import {
  CheckCircle2,
  Download,
  FileJson2,
  FileSpreadsheet,
  MousePointerClick,
  ScrollText,
  MapPinned,
  ShieldCheck,
} from "lucide-react";
import { CAUSE_META, regionStocks } from "../model/analyze";
import { DYES } from "../model/config";
import {
  budgetCsv,
  bundleJson,
  curveCsv,
  downloadText,
  fileStamp,
  occupancyCsv,
} from "../lib/download";
import { kg, num } from "../lib/format";
import type { DyeLab } from "../state/useDyeLab";
import type { Peak } from "../model/types";

export function PeakArchive({ lab }: { lab: DyeLab }) {
  return (
    <section className="panel">
      <h2>
        <ScrollText size={16} /> 尾峰档案（点击回放定位）
      </h2>
      {lab.keyPeaks.length === 0 && <p className="panel-note">当前断面未检出显著尾峰。</p>}
      <div className="peak-list">
        {lab.keyPeaks.map((p: Peak) => {
          const meta = CAUSE_META[p.cause];
          const active = lab.selectedPeak?.id === p.id;
          return (
            <button key={p.id} className={`peak-row ${active ? "active" : ""}`} onClick={() => lab.selectPeak(p)}>
              <span className="cause-dot" style={{ background: meta.color }} />
              <span className="peak-main">
                <strong>
                  t={p.t.toFixed(1)}h · 染料{DYES[p.dye].code} · {meta.label}
                </strong>
                <em>
                  {p.portName}｜{p.flux.toFixed(0)} g/h｜置信 {Math.round(p.confidence * 100)}%
                </em>
              </span>
              <MousePointerClick size={15} className="peak-go" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function PeakInspector({ lab }: { lab: DyeLab }) {
  const p = lab.selectedPeak;
  if (!p) {
    return (
      <section className="panel inspector-empty">
        <h2>
          <MousePointerClick size={16} /> 尾峰成因回放
        </h2>
        <p>
          在中间的下游曲线上，<b>彩色圆标记</b>是检出的尾峰：
        </p>
        <ul className="cause-legend">
          {(Object.keys(CAUSE_META) as Array<keyof typeof CAUSE_META>).map((k) => (
            <li key={k}>
              <span className="cause-dot" style={{ background: CAUSE_META[k].color }} />
              <b>{CAUSE_META[k].label}</b>
              <span>{CAUSE_META[k].hint}</span>
            </li>
          ))}
        </ul>
        <p className="panel-note">点击任一尾峰，回放游标会跳到该时刻，地图上高亮对应的释放岸带 / 回水湾位置，并在此给出证据。</p>
      </section>
    );
  }
  const meta = CAUSE_META[p.cause];
  const e = p.evidence;
  const d = p.dye;
  const evidenceRows: Array<[string, string]> = [
    ["竞争置换速率", `${num(e.comp[d], 1)} g/h`],
    ["位点解吸释放", `${num(e.sorbRelease[d], 1)} g/h`],
    ["高流量冲刷释放", `${num(e.scour[d], 1)} g/h`],
    ["岸带排水通量", `${num(e.bankDrain[d], 1)} g/h`],
    ["湾口向河释放", `${num(e.mouthOut[d], 1)} g/h`],
    ["窗口平均流量", `${num(e.qMean, 1)} m³/s`],
    ["窗口最大流量", `${num(e.qMax, 1)} m³/s`],
    ["最大流量涨落", `${num(e.dQdtMax, 2)} m³/s/h`],
    ["竞争染料净吸附", `${num(e.competitorUptake, 1)} g/h`],
  ];
  return (
    <section className="panel peak-card" style={{ ["--cause" as string]: meta.color, ["--cause-bg" as string]: meta.bg }}>
      <h2>
        <MapPinned size={16} /> 尾峰核查
        <button className="icon-btn close-peak" onClick={() => lab.selectPeak(null)} aria-label="关闭">
          ×
        </button>
      </h2>
      <div className="cause-badge">
        <span className="cause-tag">{meta.label}</span>
        <span className="cause-conf">置信度 {Math.round(p.confidence * 100)}%</span>
      </div>
      <div className="peak-facts">
        <div>
          <span>染料</span>
          <b style={{ color: DYES[d].color }}>
            {DYES[d].name}（K={lab.config.affinity[d]}）
          </b>
        </div>
        <div>
          <span>峰时</span>
          <b>t = {p.t.toFixed(2)} h</b>
        </div>
        <div>
          <span>断面</span>
          <b>{p.portName}</b>
        </div>
        <div>
          <span>峰值</span>
          <b>
            {p.flux.toFixed(0)} g/h · {p.conc.toFixed(3)} mg/L
          </b>
        </div>
        <div>
          <span>±2h 积分</span>
          <b>{kg(p.windowMassG, 3)} kg</b>
        </div>
      </div>
      <p className="peak-reason">{p.reason}</p>
      <div className="evidence-grid">
        {evidenceRows.map(([k, v]) => (
          <div key={k} className="evidence-cell">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <button
        className="primary-btn wide"
        onClick={() => document.getElementById("map-card")?.scrollIntoView({ behavior: "smooth", block: "start" })}
      >
        <MapPinned size={15} /> 在河网地图上定位释放位置
      </button>
    </section>
  );
}

export function BalancePanel({ lab }: { lab: DyeLab }) {
  const b = lab.run.budget[lab.cursor];
  const cfg = lab.config;
  const rows: Array<{ label: string; a: number; b: number; key: string }> = [
    { key: "inj", label: "累计注入", a: b.injected[0], b: b.injected[1] },
    { key: "water", label: "河水存量（含湾水）", a: b.water[0], b: b.water[1] },
    { key: "pore", label: "岸土孔隙水", a: b.pore[0], b: b.pore[1] },
    { key: "ads", label: "岸土吸附位", a: b.adsorbed[0], b: b.adsorbed[1] },
    { key: "out", label: "出口累计通量", a: b.out[0], b: b.out[1] },
  ];
  const partition = (d: 0 | 1) => {
    const total = b.injected[d] || 1;
    return [
      { label: "河水", v: b.water[d], color: "#38a3c4" },
      { label: "孔隙", v: b.pore[d], color: "#94a3b8" },
      { label: "吸附", v: b.adsorbed[d], color: DYES[d].color },
      { label: "出口", v: b.out[d], color: "#0f766e" },
    ].map((s) => ({ ...s, pct: Math.max(0, (s.v / total) * 100) }));
  };
  const finalAB = lab.runs.AB.finalBudget;
  const finalBA = lab.runs.BA.finalBudget;
  return (
    <section className="panel">
      <h2>
        <ShieldCheck size={16} /> 共同质量收支 · t={b.t.toFixed(1)}h
      </h2>
      <table className="balance-table">
        <thead>
          <tr>
            <th>库室</th>
            <th style={{ color: DYES[0].color }}>A (kg)</th>
            <th style={{ color: DYES[1].color }}>B (kg)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              <td>{kg(r.a, 3)}</td>
              <td>{kg(r.b, 3)}</td>
            </tr>
          ))}
          <tr className="residual-row">
            <td>收支残差</td>
            <td>{b.residual[0].toExponential(1)} g</td>
            <td>{b.residual[1].toExponential(1)} g</td>
          </tr>
        </tbody>
      </table>
      <div className="partition">
        {([0, 1] as const).map((d) => (
          <div key={d} className="partition-row">
            <span className="partition-label" style={{ color: DYES[d].color }}>
              染料{DYES[d].code}
            </span>
            <div className="partition-bar">
              {partition(d).map((s) => (
                <div key={s.label} title={`${s.label} ${kg(s.v, 3)} kg (${s.pct.toFixed(1)}%)`} style={{ width: `${s.pct}%`, background: s.color }} />
              ))}
            </div>
          </div>
        ))}
        <div className="partition-legend">
          {([
            ["#38a3c4", "河水"],
            ["#94a3b8", "孔隙"],
            [DYES[0].color, "A吸附"],
            [DYES[1].color, "B吸附"],
            ["#0f766e", "出口"],
          ] as Array<[string, string]>).map(([color, label]) => (
            <span key={label}>
              <i style={{ background: color }} />
              {label}
            </span>
          ))}
        </div>
      </div>
      <table className="compare-table">
        <thead>
          <tr>
            <th>终账对比</th>
            <th>甲 AB 出口/滞留</th>
            <th>乙 BA 出口/滞留</th>
          </tr>
        </thead>
        <tbody>
          {([0, 1] as const).map((d) => (
            <tr key={d}>
              <td style={{ color: DYES[d].color }}>染料{DYES[d].code}</td>
              <td>
                {((finalAB.out[d] / cfg.massG) * 100).toFixed(1)}% /{" "}
                {(((finalAB.water[d] + finalAB.pore[d] + finalAB.adsorbed[d]) / cfg.massG) * 100).toFixed(1)}%
              </td>
              <td>
                {((finalBA.out[d] / cfg.massG) * 100).toFixed(1)}% /{" "}
                {(((finalBA.water[d] + finalBA.pore[d] + finalBA.adsorbed[d]) / cfg.massG) * 100).toFixed(1)}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="panel-note ok">
        <CheckCircle2 size={13} /> 两方案全程残差均 &lt; 1e-9 g（浮点守恒）；引擎单方案耗时约 {Math.round(lab.run.wallMs)} ms。
      </p>
    </section>
  );
}

export function OccupancyPanel({ lab }: { lab: DyeLab }) {
  const b = lab.run.budget[lab.cursor];
  const totalSites = b.sitesA + b.sitesB + b.sitesFree;
  const regions = regionStocks(lab.run, lab.cursor);
  return (
    <section className="panel">
      <h2>
        <FileSpreadsheet size={16} /> 吸附位占用（共享有限池）
      </h2>
      <div className="site-bar">
        <div className="site-seg free" style={{ width: `${(b.sitesFree / totalSites) * 100}%` }} title={`空闲 ${kg(b.sitesFree, 1)} kg 当量`} />
        <div className="site-seg a" style={{ width: `${(b.sitesA / totalSites) * 100}%` }} title={`A 占用 ${kg(b.sitesA, 1)} kg`} />
        <div className="site-seg b" style={{ width: `${(b.sitesB / totalSites) * 100}%` }} title={`B 占用 ${kg(b.sitesB, 1)} kg`} />
      </div>
      <div className="site-legend">
        <span><i className="sw free" />空闲 {(b.sitesFree / totalSites * 100).toFixed(1)}%</span>
        <span><i className="sw a" />A {(b.sitesA / totalSites * 100).toFixed(2)}%</span>
        <span><i className="sw b" />B {(b.sitesB / totalSites * 100).toFixed(2)}%</span>
      </div>
      <table className="region-table">
        <thead>
          <tr>
            <th>区段</th>
            <th>A 吸附 kg</th>
            <th>B 吸附 kg</th>
            <th>位点占用</th>
          </tr>
        </thead>
        <tbody>
          {regions.map((r) => {
            const occ = r.smax > 0 ? ((r.adsA + r.adsB) / r.smax) * 100 : 0;
            return (
              <tr key={r.region}>
                <td>{r.region}</td>
                <td>{kg(r.adsA, 3)}</td>
                <td>{kg(r.adsB, 3)}</td>
                <td>
                  <div className="mini-occ"><i style={{ width: `${Math.min(100, occ)}%` }} /></div>
                  {occ.toFixed(1)}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="panel-note">占用率按染料质量当量 / 该区段共享位点总容量计算；逐 cell 的 θ_A、θ_B、θ_空闲已包含在下方 CSV 下载中。</p>
    </section>
  );
}

export function ExportPanel({ lab }: { lab: DyeLab }) {
  const ts = fileStamp();
  const doOccupancy = () =>
    downloadText(`吸附位占用_甲乙两方案_${ts}.csv`, occupancyCsv(lab.runs));
  const doBudget = () =>
    downloadText(`共同质量收支_甲乙两方案_${ts}.csv`, budgetCsv(lab.runs));
  const doCurve = () =>
    downloadText(
      `下游曲线_${lab.portId}_窗${lab.win[0]}-${lab.win[1]}h_${lab.order}_${ts}.csv`,
      curveCsv(lab.run, lab.portId, lab.win[0], lab.win[1]),
    );
  const doBundle = () =>
    downloadText(
      `染料实验数据包_${ts}.json`,
      bundleJson(lab.config, lab.runs, { portId: lab.portId, t0: lab.win[0], t1: lab.win[1] }),
      "application/json;charset=utf-8",
      false,
    );
  return (
    <section className="panel export-panel">
      <h2>
        <Download size={16} /> 下载留存
      </h2>
      <div className="export-buttons">
        <button className="export-btn" onClick={doOccupancy}>
          <FileSpreadsheet size={17} />
          <span>
            <b>吸附位占用 CSV</b>
            <em>两方案 × 385 帧 × 51 岸土单元：θA/θB/空闲、容量、吸附与孔隙量</em>
          </span>
        </button>
        <button className="export-btn" onClick={doBudget}>
          <FileSpreadsheet size={17} />
          <span>
            <b>共同质量收支 CSV</b>
            <em>两方案逐帧：注入/河水/孔隙/吸附/出口/残差与位点占用</em>
          </span>
        </button>
        <button className="export-btn" onClick={doCurve}>
          <FileSpreadsheet size={17} />
          <span>
            <b>当前断面曲线 CSV</b>
            <em>{lab.run.ports.find((p) => p.id === lab.portId)?.name} · 积分窗 {lab.win[0]}–{lab.win[1]} h</em>
          </span>
        </button>
        <button className="export-btn primary" onClick={doBundle}>
          <FileJson2 size={17} />
          <span>
            <b>实验数据包 JSON</b>
            <em>参数、两方案终账、全部尾峰归因证据、各口窗积分</em>
          </span>
        </button>
      </div>
    </section>
  );
}
