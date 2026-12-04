import { useMemo } from "react";
import { FlaskConical, MapPin, Settings2, RotateCcw, Clock3 } from "lucide-react";
import { DYES, WINDOW_PRESETS } from "../model/config";
import { integrateWindow } from "../model/analyze";
import type { DyeLab } from "../state/useDyeLab";
import type { DyeConfig } from "../model/types";

export function ScenarioPanel({ lab }: { lab: DyeLab }) {
  const { order, setOrder, config } = lab;
  return (
    <section className="panel">
      <h2>
        <FlaskConical size={16} /> 投放次序对照
      </h2>
      <div className="order-tabs">
        {(["AB", "BA"] as const).map((o) => (
          <button key={o} className={`order-card ${order === o ? "active" : ""}`} onClick={() => setOrder(o)}>
            <span className="order-title">{o === "AB" ? "方案甲 · A→B" : "方案乙 · B→A"}</span>
            <span className="order-sub">
              t={config.injStart[0].toFixed(0)}h 投 {o === "AB" ? "A 低亲和" : "B 高亲和"}
              <br />
              t={config.injStart[1].toFixed(0)}h 投 {o === "AB" ? "B 高亲和" : "A 低亲和"}
            </span>
            <span className="order-dots">
              <i style={{ background: DYES[o === "AB" ? 0 : 1].color }} />
              <i style={{ background: DYES[o === "AB" ? 1 : 0].color }} />
              各 {config.massG / 1000} kg
            </span>
          </button>
        ))}
      </div>
      <p className="panel-note">
        两次投放<strong>总量相同</strong>、次序相反。后投的高亲和染料会竞争占用有限吸附位，把先吸附的旧染料挤回水中；切换方案后下游尾峰的组成与时间应明显不同。
      </p>
    </section>
  );
}

export function PortWindowPanel({ lab }: { lab: DyeLab }) {
  const { run, portId, setPortId, win, setWin } = lab;
  const port = run.ports.find((p) => p.id === portId) ?? run.ports[run.ports.length - 1];
  const table = useMemo(
    () =>
      ([0, 1] as const).map((d) => ({
        d,
        ...integrateWindow(run, portId, d, win[0], win[1]),
      })),
    [run, portId, win],
  );

  return (
    <section className="panel">
      <h2>
        <MapPin size={16} /> 采样口与积分窗
      </h2>
      <div className="port-list">
        {run.ports.map((p) => (
          <button key={p.id} className={`port-btn ${p.id === portId ? "active" : ""}`} onClick={() => setPortId(p.id)}>
            <span className="port-short">{p.short}</span>
            <span className="port-name">{p.name}</span>
          </button>
        ))}
      </div>
      <p className="port-desc">{port.desc}</p>

      <div className="window-presets">
        {WINDOW_PRESETS.map((w) => (
          <button
            key={w.name}
            className={Math.abs(win[0] - w.t0) < 0.01 && Math.abs(win[1] - w.t1) < 0.01 ? "active" : ""}
            title={w.hint}
            onClick={() => setWin([w.t0, w.t1])}
          >
            {w.name}
          </button>
        ))}
      </div>
      <div className="window-inputs">
        <label>
          起 <input
            type="number"
            min={0}
            max={config_T(lab)}
            step={0.5}
            value={win[0]}
            onChange={(e) => setWin([Math.max(0, Math.min(win[1] - 0.5, Number(e.target.value))), win[1]])}
          /> h
        </label>
        <label>
          止 <input
            type="number"
            min={0}
            max={config_T(lab)}
            step={0.5}
            value={win[1]}
            onChange={(e) => setWin([win[0], Math.max(win[0] + 0.5, Math.min(config_T(lab), Number(e.target.value)))])}
          /> h
        </label>
      </div>

      <table className="integral-table">
        <thead>
          <tr>
            <th>染料</th>
            <th>窗内积分</th>
            <th>占投放</th>
            <th>窗内峰浓度</th>
            <th>峰时</th>
          </tr>
        </thead>
        <tbody>
          {table.map((row) => (
            <tr key={row.d}>
              <td>
                <span className="dye-dot" style={{ background: DYES[row.d].color }} />
                {DYES[row.d].code}
              </td>
              <td>{(row.massG / 1000).toFixed(3)} kg</td>
              <td>{((row.massG / lab.config.massG) * 100).toFixed(1)}%</td>
              <td>{row.peakConc.toFixed(3)} mg/L</td>
              <td>{row.peakT.toFixed(1)} h</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="panel-note">积分按断面净通量（对流+弥散）对时间梯形积分；也可直接在曲线上拖框选窗。</p>
    </section>
  );
}

function config_T(lab: DyeLab): number {
  return lab.config.T;
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="param-slider">
      <span>
        {label} <em>{display}</em>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function ParamPanel({ lab }: { lab: DyeLab }) {
  const c = lab.config;
  const gap = +(c.injStart[1] - c.injStart[0]).toFixed(1);
  const patch = (p: Partial<DyeConfig>) => lab.patchConfig(p);
  return (
    <section className="panel">
      <details className="param-details">
        <summary>
          <Settings2 size={16} /> 模型参数
          <span className="details-hint">调参后自动重算两方案</span>
        </summary>
        <div className="param-body">
          <Slider
            label="单次投放质量"
            value={c.massG}
            min={5000}
            max={20000}
            step={500}
            display={`${c.massG / 1000} kg`}
            onChange={(v) => patch({ massG: v })}
          />
          <Slider
            label="两次投放间隔"
            value={gap}
            min={6}
            max={16}
            step={0.5}
            display={`${gap} h`}
            onChange={(v) => patch({ injStart: [c.injStart[0], +(c.injStart[0] + v).toFixed(1)] })}
          />
          <Slider
            label="A 亲和系数 K_A"
            value={c.affinity[0]}
            min={0.05}
            max={1.2}
            step={0.05}
            display={`${c.affinity[0].toFixed(2)} m³/g`}
            onChange={(v) => patch({ affinity: [v, c.affinity[1]] })}
          />
          <Slider
            label="B 亲和系数 K_B"
            value={c.affinity[1]}
            min={2}
            max={12}
            step={0.5}
            display={`${c.affinity[1].toFixed(1)} m³/g`}
            onChange={(v) => patch({ affinity: [c.affinity[0], v] })}
          />
          <Slider
            label="吸附位密度"
            value={c.siteDensity}
            min={0.3}
            max={4}
            step={0.1}
            display={`${c.siteDensity.toFixed(1)} g/m³`}
            onChange={(v) => patch({ siteDensity: v })}
          />
          <Slider
            label="竞争置换速率"
            value={c.compK}
            min={0}
            max={10}
            step={0.2}
            display={`${c.compK.toFixed(1)} /h`}
            onChange={(v) => patch({ compK: v })}
          />
          <Slider
            label="冲刷释放系数"
            value={c.scourK}
            min={0}
            max={0.25}
            step={0.005}
            display={c.scourK.toFixed(3)}
            onChange={(v) => patch({ scourK: v })}
          />
          <Slider
            label="干湿脉冲强度"
            value={c.wetAmp}
            min={0}
            max={30}
            step={1}
            display={`+${c.wetAmp} m³/s`}
            onChange={(v) => patch({ wetAmp: v })}
          />
          <Slider
            label="挖通回水湾时刻"
            value={c.bayOpenTime}
            min={18}
            max={40}
            step={1}
            display={`t=${c.bayOpenTime} h`}
            onChange={(v) => patch({ bayOpenTime: v })}
          />
          <button className="ghost-btn" onClick={lab.resetConfig}>
            <RotateCcw size={13} /> 恢复默认参数
          </button>
          <p className="panel-note">
            <Clock3 size={12} /> 积分步长 0.05 h，帧间隔 0.25 h；每次调参同时重算甲/乙两次相反次序投放。
          </p>
        </div>
      </details>
    </section>
  );
}
