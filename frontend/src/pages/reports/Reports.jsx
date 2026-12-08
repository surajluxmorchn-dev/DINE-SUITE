import { useState } from 'react';
import {
  BadgePercent, Ban, ClipboardList, Download, FileText, Percent, ShoppingBag, Timer, Users,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { downloadFile } from '../../services/api.js';
import { inr, shortDate } from '../../utils/format.js';
import banner from '../../assets/reports-banner.jpg';
import './Reports.css';

const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['custom', 'Custom']];
const TYPE = { dine_in: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery' };
const METHOD = { cash: 'Cash', upi: 'UPI', card: 'Card', zomato: 'Zomato', swiggy: 'Swiggy', wallet: 'Wallet' };
const PALETTE = ['#4f9d70', '#86b79a', '#7d86bd', '#d5a55e', '#66a7ad', '#dd8a77'];
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const fmtK = (v) => (v >= 1000 ? `${Math.round(v / 1000)}K` : `${Math.round(v)}`);

export function Change({ value, label = 'vs previous period' }) {
  if (value === null || value === undefined) return null;
  return (
    <span className={value >= 0 ? 'rp-up' : 'rp-down'}>
      {value >= 0 ? '▲' : '▼'} {value >= 0 ? '+' : '−'}{Math.abs(value)}% {label}
    </span>
  );
}

function Spark({ data, color }) {
  const vals = data && data.length > 1 ? data : [0, 0];
  const max = Math.max(...vals);
  const min = Math.min(...vals, 0);
  const span = max - min || 1;
  const pts = vals.map((v, i) => {
    const x = (i / Math.max(vals.length - 1, 1)) * 92;
    const y = 36 - ((v - min) / span) * 30;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="rp-spark" viewBox="0 0 92 38" width="86" height="34" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SalesTrend({ points }) {
  const W = 720;
  const H = 258;
  const L = 48;
  const R = 18;
  const T = 42;
  const B = 30;
  const vals = points.map((p) => p.value);
  const raw = Math.max(...vals, 1);
  const stepBase = raw > 20000 ? 10000 : raw > 5000 ? 5000 : 1000;
  const max = Math.ceil(raw / stepBase) * stepBase;
  const min = Math.min(...vals);
  const x = (i) => L + (i / Math.max(points.length - 1, 1)) * (W - L - R);
  const y = (v) => H - B - (v / max) * (H - T - B);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L ${x(points.length - 1).toFixed(1)} ${H - B} L ${L} ${H - B} Z`;
  const peak = vals.reduce((best, v, i) => (v > vals[best] ? i : best), 0);
  const step = Math.max(1, Math.ceil(points.length / 8));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const px = x(peak);
  const py = y(vals[peak]);
  const near = px > W - 120;

  return (
    <svg className="rp-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sales trend">
      <defs>
        <linearGradient id="rp-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#79c68f" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#79c68f" stopOpacity="0.04" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#eeeeee" />
          <text x={L - 10} y={y(t) + 4} textAnchor="end" className="rp-axis">{fmtK(t)}</text>
        </g>
      ))}
      <path d={area} fill="url(#rp-fill)" />
      <path d={line} fill="none" stroke="#3f7f54" strokeWidth="2.2" strokeLinejoin="round" />
      {points.map((p, i) => (i % step === 0 || i === points.length - 1 ? (
        <text key={`${p.label}-${i}`} x={x(i)} y={H - 8} textAnchor="middle" className="rp-axis">{p.label}</text>
      ) : null))}
      {min > 0 && <text x={W - R} y={H - B - 8} textAnchor="end" className="rp-min">{inr(min)}</text>}
      {points[peak] && (
        <g>
          <line x1={px} x2={px} y1={py} y2={H - B} stroke="#b8d4b4" strokeDasharray="3 4" />
          <circle cx={px} cy={py} r="4.5" fill="#3f7f54" stroke="#fff" strokeWidth="1.5" />
          <g transform={`translate(${px},${py})`}>
            <rect x={near ? -92 : 8} y="-40" width="84" height="30" rx="7" fill="#fff" stroke="#ece6da" />
            <text x={near ? -50 : 50} y="-27" textAnchor="middle" className="rp-peak-val">{inr(points[peak].value)}</text>
            <text x={near ? -50 : 50} y="-17" textAnchor="middle" className="rp-peak-lbl">{points[peak].label}</text>
          </g>
        </g>
      )}
    </svg>
  );
}

function Donut({ data, center, sub }) {
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  let acc = 0;
  const stops = data.length
    ? data.map((d, i) => {
      const start = (acc / total) * 360;
      acc += d.value;
      const end = (acc / total) * 360;
      return `${PALETTE[i % PALETTE.length]} ${start.toFixed(2)}deg ${end.toFixed(2)}deg`;
    }).join(', ')
    : '#eceae3 0deg 360deg';

  return (
    <div className="rp-donut-wrap">
      <div className="rp-donut" style={{ background: `conic-gradient(${stops})` }} role="img" aria-label={`${sub} ${center}`}>
        <div className="rp-hole">
          <b>{center}</b>
          {sub && <span>{sub}</span>}
        </div>
      </div>
      <div className="rp-legend">
        {data.map((d, i) => (
          <div key={d.label} className="rp-lg">
            <i style={{ background: PALETTE[i % PALETTE.length] }} />
            <span>{d.label}</span>
            <b>{Math.round((d.value / total) * 100)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniBars({ data, color, labelEvery = 3 }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="rp-bars">
      {data.map((d, i) => (
        <div key={`${d.label}-${i}`} className="rp-barcol" title={`${d.label}: ${d.value}`}>
          <span className="rp-barspace" />
          <div className="rp-bar" style={{ height: `${Math.max(6, (d.value / max) * 100)}%`, background: color }} />
          {i % labelEvery === 0 ? <em>{d.label}</em> : <em className="rp-barhide" />}
        </div>
      ))}
    </div>
  );
}

export default function Reports() {
  const [range, setRange] = useState('7d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const qs = range === 'custom' ? (from && to ? `range=custom&from=${from}&to=${to}` : null) : `range=${range}`;
  const { data: s, loading, error } = useApi(qs ? `reports/summary/?${qs}` : null, { poll: 60000 });

  const exportCsv = async (kind) => {
    const r = await downloadFile(`reports/export/?kind=${kind}&${qs}`, `lux-cafe-${kind}.csv`);
    setMsg(r.ok ? '' : r.message);
  };

  const sales = s ? s.daily.some((d) => d.revenue > 0) : false;
  const hours = s ? s.hourly.filter((h) => h.hour >= 8 && h.hour <= 23) : [];
  const methods = s ? Object.entries(s.byMethod).filter(([, v]) => v > 0).map(([k, v]) => ({ label: METHOD[k] || k.toUpperCase(), value: v })) : [];
  const cats = s ? s.categories.slice(0, 6).map((c) => ({ label: c.name, value: c.revenue })) : [];
  const catTotal = cats.reduce((a, c) => a + c.value, 0);
  const single = s ? s.daily.length === 1 : false;
  const trend = s ? (single
    ? hours.map((h) => ({ label: hourLabel(h.hour), value: h.revenue }))
    : s.daily.map((d) => ({ label: shortDate(d.date), value: d.revenue }))) : [];
  const revSpark = s ? (single ? hours.map((h) => h.revenue) : s.daily.map((d) => d.revenue)) : [];
  const ordSpark = s ? (single ? hours.map((h) => h.orders) : s.daily.map((d) => d.orders)) : [];
  const avgDaily = s ? s.daily.map((d) => (d.orders ? d.revenue / d.orders : 0)) : [];
  const avgSpark = avgDaily.length > 1 ? avgDaily : revSpark;
  const discPct = s && s.revenue + s.discount > 0 ? Math.round((s.discount / (s.revenue + s.discount)) * 100) : 0;
  const cancelPct = s && s.orders ? Math.round((s.cancelled.count / s.orders) * 100) : 0;

  return (
    <div className="rp-page">

      <header className="rp-banner">
        <span className="rp-emblem" aria-hidden="true"><FileText size={26} strokeWidth={1.9} /></span>
        <div className="rp-banner-txt">
          <h1>Report Analytics</h1>
          <p>Daily operations report and performance insights</p>
        </div>
        <div className="rp-banner-pic" aria-hidden="true">
          <img src={banner} alt="" />
        </div>
      </header>

      <div className="rp-toolbar">
        <div className="rp-chips">
          {RANGES.map(([v, l]) => (
            <button key={v} className={`rp-chip${range === v ? ' on' : ''}`} onClick={() => setRange(v)}>{l}</button>
          ))}
        </div>
        {range === 'custom' && <>
          <input className="rp-date" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input className="rp-date" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </>}
        <div className="rp-exports">
          <button className="rp-export" disabled={!qs || !sales} onClick={() => exportCsv('daily')}><Download size={14} />Daily sales</button>
          <button className="rp-export" disabled={!qs || !sales} onClick={() => exportCsv('bills')}><Download size={14} />All bills</button>
          <button className="rp-export" disabled={!qs || !sales} onClick={() => exportCsv('dishes')}><Download size={14} />Dishes</button>
        </div>
      </div>

      {(error || msg) && <div className="alert" role="alert" style={{ marginBottom: 14 }}>{error || msg}</div>}
      {range === 'custom' && !qs && <p className="rp-empty">Pick a from and to date</p>}
      {qs && loading && !s && <p className="rp-empty">Loading report...</p>}

      {s && (
        <>
          <div className="rp-kpis">
            <article className="rp-kpi lav">
              <div className="rp-kpi-top">
                <span className="rp-kpi-ico"><ShoppingBag size={21} /></span>
                <div className="rp-kpi-txt">
                  <span className="rp-kpi-label">Sales revenue</span>
                  <b className="rp-kpi-value">{inr(s.revenue)}</b>
                </div>
                <Spark data={revSpark} color="#4f9d70" />
              </div>
              <div className="rp-kpi-foot"><Change value={s.revenueChange} /></div>
            </article>

            <article className="rp-kpi mint">
              <div className="rp-kpi-top">
                <span className="rp-kpi-ico"><ClipboardList size={21} /></span>
                <div className="rp-kpi-txt">
                  <span className="rp-kpi-label">Paid bills</span>
                  <b className="rp-kpi-value">{s.orders}</b>
                </div>
                <Spark data={ordSpark} color="#6caf80" />
              </div>
              <div className="rp-kpi-foot"><span className="rp-hint">Avg bill {inr(s.avgBill)}</span></div>
            </article>

            <article className="rp-kpi amber">
              <div className="rp-kpi-top">
                <span className="rp-kpi-ico"><Users size={21} /></span>
                <div className="rp-kpi-txt">
                  <span className="rp-kpi-label">Avg order value</span>
                  <b className="rp-kpi-value">{inr(s.avgBill)}</b>
                </div>
                <Spark data={avgSpark} color="#b58a56" />
              </div>
              <div className="rp-kpi-foot"><span className="rp-hint">Per paid bill</span></div>
            </article>

            <article className="rp-kpi sky">
              <div className="rp-kpi-top">
                <span className="rp-kpi-ico"><Percent size={21} /></span>
                <div className="rp-kpi-txt">
                  <span className="rp-kpi-label">Tax + service</span>
                  <b className="rp-kpi-value">{inr(s.tax + s.serviceCharge)}</b>
                </div>
              </div>
              <div className="rp-kpi-foot"><span className="rp-hint">Discounts {inr(s.discount)}</span></div>
            </article>
          </div>

          {!sales ? <div className="rp-card"><p className="rp-empty">No paid bills in this period</p></div> : (
            <>
              <div className="rp-row2">
                <section className="rp-card">
                  <h3 className="rp-h">Sales trend</h3>
                  <div className="rp-trend-wrap"><SalesTrend points={trend} /></div>
                </section>

                <section className="rp-card">
                  <h3 className="rp-h">Items performance</h3>
                  <div className="rp-table-wrap">
                    <table className="rp-table">
                      <thead>
                        <tr><th>Items</th><th>Sold</th><th>Revenue</th></tr>
                      </thead>
                      <tbody>
                        {s.topDishes.slice(0, 6).map((d, i) => (
                          <tr key={d.name}>
                            <td>
                              <div className="rp-item">
                                <span className="rp-thumb" style={{ background: `linear-gradient(140deg, ${PALETTE[i % PALETTE.length]}, ${PALETTE[(i + 2) % PALETTE.length]})` }}>{d.name.slice(0, 1).toUpperCase()}</span>
                                <b>{d.name}</b>
                              </div>
                            </td>
                            <td>{d.qty}</td>
                            <td>{inr(d.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              <div className="rp-row3">
                <section className="rp-card">
                  <h3 className="rp-h">Payment methods</h3>
                  <Donut data={methods} center={inr(s.revenue)} sub="Total sales" />
                </section>

                <section className="rp-card">
                  <h3 className="rp-h rp-h-ico"><i className="rp-ico green"><BadgePercent size={14} /></i>Discounts</h3>
                  <div className="rp-stat">
                    <b className="rp-stat-val">{inr(s.discount)}</b>
                    <span className="rp-stat-sub">{discPct}% of total sales</span>
                    <div className="rp-meter green"><i style={{ width: `${Math.min(100, discPct)}%` }} /></div>
                    <small className="rp-cap">Recorded on paid bills</small>
                  </div>
                </section>

                <section className="rp-card">
                  <h3 className="rp-h rp-h-ico"><i className="rp-ico red"><Ban size={14} /></i>Cancellations</h3>
                  <div className="rp-stat">
                    <b className="rp-stat-val">{s.cancelled.count}</b>
                    <span className="rp-stat-sub">{cancelPct}% of paid bills</span>
                    <div className="rp-meter red"><i style={{ width: `${Math.min(100, cancelPct)}%` }} /></div>
                    <small className="rp-cap">{inr(s.cancelled.amount)} cancelled value</small>
                  </div>
                </section>

                <section className="rp-card">
                  <h3 className="rp-h rp-h-ico"><i className="rp-ico gold"><Timer size={14} /></i>Kitchen speed</h3>
                  <div className="rp-kitchen">
                    <div><span>Items cooked</span><b>{s.kitchen.items}</b></div>
                    <div><span>Average prep time</span><b>{s.kitchen.avgPrep} min</b></div>
                    <div><span>Within target time</span><b>{s.kitchen.onTimePct === null ? '–' : `${s.kitchen.onTimePct}%`}</b></div>
                  </div>
                </section>
              </div>

              <div className="rp-row4">
                <section className="rp-card">
                  <h3 className="rp-h">Busy hours</h3>
                  <MiniBars data={hours.map((h) => ({ label: hourLabel(h.hour), value: h.orders }))} color="#6caf80" labelEvery={3} />
                  <p className="rp-note">Paid bills per hour</p>
                </section>

                <section className="rp-card">
                  <h3 className="rp-h">Sales by category</h3>
                  <Donut data={cats} center={inr(catTotal)} sub="₹ sales" />
                </section>
              </div>

              <div className="rp-row5">
                <section className="rp-card">
                  <h3 className="rp-h">Waiter performance</h3>
                  <div className="rp-table-wrap">
                    <table className="rp-table">
                      <thead>
                        <tr><th>Waiter</th><th>Paid bills</th><th>Revenue</th><th>Avg bill</th></tr>
                      </thead>
                      <tbody>
                        {s.waiters.map((w, i) => (
                          <tr key={w.name}>
                            <td>
                              <div className="rp-item">
                                <span className="rp-thumb" style={{ background: `linear-gradient(140deg, ${PALETTE[i % PALETTE.length]}, ${PALETTE[(i + 2) % PALETTE.length]})` }}>{w.name.slice(0, 1).toUpperCase()}</span>
                                <b>{w.name}</b>
                              </div>
                            </td>
                            <td>{w.orders}</td>
                            <td>{inr(w.revenue)}</td>
                            <td>{inr(w.revenue / w.orders)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="rp-card">
                  <h3 className="rp-h">Order types</h3>
                  <div className="rp-list">
                    {s.byType.map((t) => (
                      <div key={t.type}>
                        <span>{TYPE[t.type] || t.type} ({t.orders})</span>
                        <b>{inr(t.revenue)}</b>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
