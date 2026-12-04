import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_CONFIG } from "../model/config";
import { runScenario } from "../model/engine";
import { collectKeyPeaks, getPeakRegistry, getPortPeaks, hotCellsForPeak } from "../model/analyze";
import type { DyeConfig, OrderKey, Peak } from "../model/types";

export type Metric = "conc" | "flux";
export type MapLayer = "mix" | "A" | "B" | "sites";

export function useDyeLab() {
  const [config, setConfig] = useState<DyeConfig>(DEFAULT_CONFIG);
  const [simConfig, setSimConfig] = useState<DyeConfig>(DEFAULT_CONFIG);
  useEffect(() => {
    const id = window.setTimeout(() => setSimConfig(config), 140);
    return () => window.clearTimeout(id);
  }, [config]);
  const deferredConfig = useDeferredValue(simConfig);

  const runs = useMemo(
    () => ({ AB: runScenario(deferredConfig, "AB"), BA: runScenario(deferredConfig, "BA") }),
    [deferredConfig],
  );

  const [order, setOrderState] = useState<OrderKey>("AB");
  const run = runs[order];

  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2); // 每次 tick 前进帧数
  const timer = useRef<number | null>(null);

  const [portId, setPortId] = useState("outlet");
  const [win, setWin] = useState<[number, number]>([0, DEFAULT_CONFIG.T]);
  const [metric, setMetric] = useState<Metric>("conc");
  const [visible, setVisible] = useState<[boolean, boolean]>([true, true]);
  const [layer, setLayer] = useState<MapLayer>("mix");
  const [overlayOther, setOverlayOther] = useState(false);
  const [selectedPeakId, setSelectedPeakId] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);

  const frameCount = run.frames.length;
  const frame = run.frames[Math.min(cursor, frameCount - 1)];

  // 参数/方案变化时回到起点并清除选择
  useEffect(() => {
    setCursor(0);
    setPlaying(false);
    setSelectedPeakId(null);
    setSelectedCell(null);
    setWin([0, deferredConfig.T]);
  }, [deferredConfig]);

  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => {
      setCursor((c) => {
        const next = c + speed;
        if (next >= frameCount - 1) {
          setPlaying(false);
          return frameCount - 1;
        }
        return next;
      });
    }, 90);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [playing, speed, frameCount]);

  const seek = (k: number) => {
    setPlaying(false);
    setCursor(Math.max(0, Math.min(frameCount - 1, Math.round(k))));
  };
  const seekTime = (t: number) => seek(Math.round(t / run.config.frameDt));
  const togglePlay = () => {
    if (cursor >= frameCount - 1) setCursor(0);
    setPlaying((p) => !p);
  };
  const stepOnce = () => {
    setPlaying(false);
    setCursor((c) => Math.min(frameCount - 1, c + 1));
  };
  const resetReplay = () => {
    setPlaying(false);
    setCursor(0);
  };

  const setOrder = (o: OrderKey) => {
    setOrderState(o);
    setSelectedPeakId(null);
  };

  const patchConfig = (patch: Partial<DyeConfig>) => setConfig((c) => ({ ...c, ...patch }));
  const resetConfig = () => setConfig(DEFAULT_CONFIG);

  const portPeaks = useMemo(() => getPortPeaks(run, portId), [run, portId]);
  const peakRegistry = useMemo(() => getPeakRegistry(run), [run]);
  const keyPeaks = useMemo(() => collectKeyPeaks(run), [run]);
  const selectedPeak: Peak | null = selectedPeakId ? peakRegistry[selectedPeakId] ?? null : null;
  const hotCells = useMemo(
    () => (selectedPeak ? hotCellsForPeak(run, selectedPeak) : []),
    [run, selectedPeak],
  );

  const selectPeak = (p: Peak | null) => {
    if (!p) {
      setSelectedPeakId(null);
      return;
    }
    setPortId(p.portId);
    setSelectedPeakId(p.id);
    seek(p.k);
  };

  const toggleDye = (d: 0 | 1) =>
    setVisible((v) => {
      const next: [boolean, boolean] = [...v] as [boolean, boolean];
      next[d] = !next[d];
      if (!next[0] && !next[1]) next[d] = true;
      return next;
    });

  return {
    config,
    simConfig,
    patchConfig,
    resetConfig,
    runs,
    order,
    setOrder,
    run,
    otherRun: runs[order === "AB" ? "BA" : "AB"],
    cursor,
    frame,
    frameCount,
    playing,
    togglePlay,
    stepOnce,
    resetReplay,
    speed,
    setSpeed,
    seek,
    seekTime,
    portId,
    setPortId,
    win,
    setWin,
    metric,
    setMetric,
    visible,
    toggleDye,
    layer,
    setLayer,
    overlayOther,
    setOverlayOther,
    portPeaks,
    peakRegistry,
    keyPeaks,
    selectedPeak,
    selectPeak,
    selectedCell,
    setSelectedCell,
    hotCells,
  };
}

export type DyeLab = ReturnType<typeof useDyeLab>;
