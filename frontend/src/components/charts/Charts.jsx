import { useId } from 'react';
import './charts.css';

const PALETTE = ['#8b5e3c', '#d4a24c', '#c0562b', '#5f8f6b', '#6f86a8'];

/* Donut: data = [{ label, value, color? }] */
export function DonutChart({ data, center = 'Total', size = 150, thickness = 22 }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = (size - thickness) / 2, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="donut-wrap">
      <div className="donut" style={{ width: size, height: size }}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(120,130,190,.14)" strokeWidth={thickness} />
          {data.map((d, i) => {
            const len = (d.value / total) * c;
            const el = <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color || PALETTE[i % 5]} strokeWidth={thickness}
              strokeDasharray={`${Math.max(len - 3, 0)} ${c}`} strokeDashoffset={-offset} strokeLinecap="round" />;
            offset += len; return el;
          })}
        </svg>
        <div className="donut-center"><b>{total}</b><small>{center}</small></div>
      </div>
      <ul className="legend">
        {data.map((d, i) => <li key={d.label}><i style={{ background: d.color || PALETTE[i % 5] }} /><span>{d.label}</span><b>{Math.round((d.value / total) * 100)}%</b></li>)}
      </ul>
    </div>
  );
}

function smooth(p) {
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/* Smooth line chart: series = [{ name, data: number[], color }], labels = string[] */
export function LineChart({ series, labels }) {
  const uid = useId().replace(/:/g, '');
  const W = 600, H = 220, pad = 14;
  const all = series.flatMap((s) => s.data), hi = Math.max(...all, 0), lo = Math.min(...all, 0);
  const max = hi * 1.1 || 1, min = lo < 0 ? lo * 1.1 : 0;   // start at 0 so an empty or one-day range still draws
  const pts = (data) => data.map((v, i) => [pad + (i * (W - pad * 2)) / Math.max(data.length - 1, 1), H - pad - ((v - min) / (max - min)) * (H - pad * 2)]);
  return (
    <div className="line-chart">
      <div className="lc-legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>{series.map((s, i) => (
          <linearGradient key={i} id={`${uid}a${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".22" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>))}
        </defs>
        {[0, 1, 2, 3].map((i) => <line key={i} x1="0" x2={W} y1={pad + (i * (H - pad * 2)) / 3} y2={pad + (i * (H - pad * 2)) / 3} stroke="rgba(120,130,190,.18)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />)}
        {series.map((s, i) => {
          const p = pts(s.data), d = smooth(p);
          return <g key={s.name}><path d={`${d} L${p[p.length - 1][0]},${H} L${p[0][0]},${H} Z`} fill={`url(#${uid}a${i})`} />
            <path d={d} fill="none" stroke={s.color} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g>;
        })}
      </svg>
      <div className="lc-labels">{labels.map((l) => <span key={l}>{l}</span>)}</div>
    </div>
  );
}

/* Ring progress: value 0-100 */
export function RingProgress({ value, label = 'Active', size = 150, thickness = 14 }) {
  const uid = useId().replace(/:/g, '');
  const r = (size - thickness) / 2, c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <defs><linearGradient id={uid}><stop offset="0" stopColor="#3b6cff" /><stop offset="1" stopColor="#22c7e8" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(120,130,190,.16)" strokeWidth={thickness} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${uid})`} strokeWidth={thickness} strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`} />
      </svg>
      <div className="ring-center"><b>{value}%</b><small>{label}</small></div>
    </div>
  );
}

/* Glossy gradient bars: data = [[label, value]] */
const BAR_COLORS = [['#d9a66b', '#8b5e3c'], ['#e0b56a', '#a8742f'], ['#d9a66b', '#8b5e3c'], ['#e6c27a', '#b8893f'], ['#d9a66b', '#8b5e3c'], ['#e0b56a', '#a8742f'], ['#d9a66b', '#8b5e3c']];
export function GlassBars({ data }) {
  const max = Math.max(...data.map((d) => d[1]), 1);
  return (
    <div className="gbars">
      {data.map(([l, v], i) => (
        <div key={l} className="gbar-col"><span>{v}</span>
          <div className="gbar" style={{ height: `${(v / max) * 82}%`, '--c1': BAR_COLORS[i % 7][0], '--c2': BAR_COLORS[i % 7][1] }} /><small>{l}</small></div>))}
    </div>
  );
}
