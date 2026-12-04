export function kg(g: number, digits = 2): string {
  return (g / 1000).toFixed(digits);
}

export function gfmt(g: number, digits = 0): string {
  if (Math.abs(g) >= 1000) return `${(g / 1000).toFixed(digits + 1)} kg`;
  return `${g.toFixed(digits)} g`;
}

export function num(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function timeLabel(t: number): string {
  return `${t.toFixed(1)} h`;
}

export function pct(part: number, whole: number, digits = 1): string {
  if (whole <= 0) return "0.0%";
  return `${((part / whole) * 100).toFixed(digits)}%`;
}

export function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
