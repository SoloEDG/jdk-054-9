import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { DYES, dyeAtSlot } from "../model/config";
import type { DyeLab } from "../state/useDyeLab";

export function ReplayBar({ lab }: { lab: DyeLab }) {
  const { frame, frameCount, cursor, playing, speed } = lab;
  const T = lab.config.T;
  const pct = (t: number) => `${(t / T) * 100}%`;
  const marks: Array<{ t: number; color: string; label: string; onClick: () => void }> = [];
  for (let slot = 0; slot < 2; slot++) {
    const dye = dyeAtSlot(lab.order, slot);
    const t = lab.config.injStart[slot];
    marks.push({
      t,
      color: DYES[dye].color,
      label: `投放${DYES[dye].code} t=${t}h`,
      onClick: () => lab.seekTime(t),
    });
  }
  marks.push({
    t: lab.config.wetCenter,
    color: "#0369a1",
    label: `干湿脉冲中心 t=${lab.config.wetCenter}h`,
    onClick: () => lab.seekTime(lab.config.wetCenter),
  });
  marks.push({
    t: lab.config.bayOpenTime,
    color: "#7c3aed",
    label: `挖通回水湾 t=${lab.config.bayOpenTime}h`,
    onClick: () => lab.seekTime(lab.config.bayOpenTime),
  });

  return (
    <div className="replay-bar">
      <div className="play-controls">
        <button className="icon-btn" title="回到起点" onClick={lab.resetReplay}>
          <RotateCcw size={16} />
        </button>
        <button className="icon-btn" title="推进一步（0.25 h）" onClick={lab.stepOnce} disabled={cursor >= frameCount - 1}>
          <StepForward size={16} />
        </button>
        <button className="play-btn" onClick={lab.togglePlay} title={playing ? "暂停" : "播放回放"}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
          <span>{playing ? "暂停" : "回放"}</span>
        </button>
        <div className="speed-seg">
          {[1, 2, 4].map((s) => (
            <button key={s} className={speed === s ? "active" : ""} onClick={() => lab.setSpeed(s)}>
              {s}×
            </button>
          ))}
        </div>
      </div>
      <div className="timeline">
        <div className="timeline-track">
          <div className="event-marks">
            {marks.map((m, i) => (
              <button
                key={i}
                className="event-mark"
                style={{ left: pct(m.t), background: m.color }}
                title={m.label}
                aria-label={m.label}
                onClick={(e) => {
                  e.stopPropagation();
                  m.onClick();
                }}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={frameCount - 1}
            step={1}
            value={cursor}
            onChange={(e) => lab.seek(Number(e.target.value))}
            aria-label="回放时间轴"
          />
        </div>
        <div className="time-row">
          <span>0 h</span>
          <strong>
            t = {frame.t.toFixed(2)} h {frame.bayOpen ? "· 湾已挖通" : "· 湾未挖通"}
          </strong>
          <span>{T} h</span>
        </div>
      </div>
    </div>
  );
}
