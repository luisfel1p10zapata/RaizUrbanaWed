export const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin dato";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

export const fmtTickCop = (v) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
};

export const fmtPctEs = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin dato";
  return `${Number(v).toFixed(1).replace(".", ",")} %`;
};

export const truncarTexto = (txt, max = 18) => {
  const s = String(txt || "").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
};

export const CHART_COLORS = {
  grid: "var(--chart-grid)",
  tick: "var(--chart-tick)",
  tickAlt: "var(--chart-tick-alt)",
  c1: "var(--chart-1)",
  c2: "var(--chart-2)",
};
