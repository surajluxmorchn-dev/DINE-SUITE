// frontend/src/pages/manager/Overview.jsx
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, Bell, CalendarDays, CheckCircle2,
  ChevronRight, CircleDollarSign, Clock3, Coffee, LayoutGrid, PackageOpen, ReceiptText,
  Moon, RefreshCw, Search, ShoppingBag, Sparkles, Sun, Timer, TrendingUp, UserCheck, Users,
  UtensilsCrossed, WalletCards, X,
} from 'lucide-react';
import Modal from '../../components/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { clock, inr, shortDate } from '../../utils/format.js';
import './Overview.css';

const PAYMENTS = [
  ['cash', 'Cash', '#4f9d70'],
  ['upi', 'UPI', '#86b79a'],
  ['card', 'Card', '#7c8fbd'],
  ['zomato', 'Zomato', '#e58a78'],
  ['swiggy', 'Swiggy', '#d5a55e'],
];

const STATUS = {
  new: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  billed: 'Billed',
  paid: 'Paid',
  cancelled: 'Cancelled',
  draft: 'Draft',
};

const num = (value, fallback = 0) => {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const compact = (value) => {
  const n = num(value);
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `₹${Math.round(n / 1000)}k`;
  return inr(n);
};

const initials = (name) => String(name || 'Manager')
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0])
  .join('')
  .toUpperCase();

const hourLabel = (hour) => {
  const h = num(hour);
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
};

const dateIso = (date) => {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const managerShiftDateRange = (range, shift, baseDate = new Date()) => {
  const end = new Date(baseDate);
  if (shift === 'night') end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setDate(start.getDate() - (range === 'week' ? 6 : 0));
  return { from: dateIso(start), to: dateIso(end) };
};

const allShiftDateRange = (range, today = new Date()) => {
  return {
    from: managerShiftDateRange(range, 'night', today).from,
    to: managerShiftDateRange(range, 'morning', today).to,
  };
};

const shiftTimeLabel = (value) => {
  const [hour, minute] = String(value || '').split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return '—';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
};

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const where = (order) => {
  if (order.orderType === 'takeaway' || order.type === 'takeaway') return 'Takeaway';
  if (order.orderType === 'delivery' || order.type === 'delivery') return 'Delivery';
  return order.table ? `Table ${order.table}` : 'Dine-in';
};

function Delta({ value }) {
  if (value === null || value === undefined || value === '') {
    return <span className="ov-delta neutral">Live period</span>;
  }

  const n = Number(value);
  if (!Number.isFinite(n)) return null;

  return (
    <span className={`ov-delta ${n < 0 ? 'down' : 'up'}`}>
      <ArrowUpRight size={12} />
      {Math.abs(n)}%
    </span>
  );
}

function TrendChart({ points }) {
  const width = 760;
  const height = 244;
  const left = 54;
  const right = 18;
  const top = 18;
  const bottom = 34;
  const innerW = width - left - right;
  const innerH = height - top - bottom;
  const maxRaw = Math.max(...points.map((p) => num(p.revenue)), 100);
  const pow = 10 ** Math.floor(Math.log10(maxRaw));
  const norm = maxRaw / pow;
  const unit = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const max = unit * pow;
  const x = (i) => points.length > 1
    ? left + (i * innerW) / (points.length - 1)
    : left + innerW / 2;
  const y = (value) => top + innerH - (num(value) / max) * innerH;
  const coords = points.map((p, i) => [x(i), y(p.revenue)]);

  let path = '';
  coords.forEach(([px, py], i) => {
    if (!i) {
      path = `M ${px} ${py}`;
      return;
    }
    const [ax, ay] = coords[i - 1];
    const cx = (ax + px) / 2;
    path += ` C ${cx} ${ay}, ${cx} ${py}, ${px} ${py}`;
  });

  const area = coords.length
    ? `${path} L ${coords[coords.length - 1][0]} ${top + innerH} L ${coords[0][0]} ${top + innerH} Z`
    : '';
  const every = Math.max(1, Math.ceil(points.length / 7));

  return (
    <svg
      className="ov-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Revenue trend chart"
    >
      <defs>
        <linearGradient id="ovRevenueArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#74c894" stopOpacity=".34" />
          <stop offset="100%" stopColor="#74c894" stopOpacity="0" />
        </linearGradient>
      </defs>

      {[0, .25, .5, .75, 1].map((tick) => {
        const gy = top + innerH - tick * innerH;
        return (
          <g key={tick}>
            <line
              x1={left}
              x2={width - right}
              y1={gy}
              y2={gy}
              className="ov-chart-grid"
            />
            <text
              x={left - 11}
              y={gy + 4}
              textAnchor="end"
              className="ov-chart-axis"
            >
              {compact(max * tick)}
            </text>
          </g>
        );
      })}

      <path d={area} fill="url(#ovRevenueArea)" />
      <path
        d={path}
        fill="none"
        stroke="#4f9d70"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {coords.map(([px, py], i) => (
        <g key={`${points[i].label}-${i}`}>
          <circle
            cx={px}
            cy={py}
            r="4"
            fill="#fffaf1"
            stroke="#4f9d70"
            strokeWidth="2.5"
          >
            <title>
              {`${points[i].label}: ${inr(points[i].revenue)} · ${points[i].orders} orders`}
            </title>
          </circle>
          {(i % every === 0 || i === points.length - 1) && (
            <text
              x={px}
              y={height - 10}
              textAnchor="middle"
              className="ov-chart-axis"
            >
              {points[i].label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function Metric({ tone, icon, label, value, foot, delta }) {
  return (
    <article className={`ov-metric ${tone}`}>
      <div className="ov-metric-top">
        <span className="ov-metric-icon">{icon}</span>
        {delta}
      </div>
      <span className="ov-metric-label">{label}</span>
      <strong>{value}</strong>
      <small>{foot}</small>
    </article>
  );
}

function PanelHeading({ eyebrow, title, action, children }) {
  return (
    <div className="ov-panel-head">
      <div>
        {eyebrow && <span className="ov-eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {children}
      </div>
      {action}
    </div>
  );
}

export default function Overview() {
  const { user } = useAuth();
  const [range, setRange] = useState('today');
  const [managerShift, setManagerShift] = useState('morning');
  const [managerShiftVisibility, setManagerShiftVisibility] = useState({
    morning: false,
    night: false,
  });
  const managerShiftEnabled = managerShiftVisibility[managerShift];
  const dataShift = managerShiftEnabled ? 'both' : managerShift;
  const dataShiftLabel = dataShift === 'both'
    ? 'Morning + Night'
    : dataShift === 'night'
      ? 'Night'
      : 'Morning';
  const managerShiftDates = dataShift === 'both'
    ? allShiftDateRange(range)
    : managerShiftDateRange(range, dataShift);

  const { data: dash, loading, error, reload: reloadDash } = useApi(
    'reports/dashboard/',
    { poll: 15000 }
  );
  const { data: tableData, reload: reloadTables } = useApi(
    'tables/',
    { poll: 30000 }
  );
  const {
    data: managerShiftData,
    loading: managerShiftsLoading,
    error: managerShiftsError,
    reload: reloadManagerShifts,
  } = useApi(
    `staff/shift-dashboard/?from=${managerShiftDates.from}&to=${managerShiftDates.to}&role=manager`,
    { poll: 60000 }
  );
  const {
    data: shiftSummaryData,
    loading: shiftSummaryLoading,
    error: shiftSummaryError,
    reload: reloadShiftSummary,
  } = useApi(
    `reports/summary/?range=custom&from=${managerShiftDates.from}&to=${managerShiftDates.to}&shift=${dataShift}`,
    { poll: 60000 }
  );

  const [query, setQuery] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const live = dash?.live || {};
  const alerts = dash?.alerts || {};
  const shiftReportUnavailable = shiftSummaryLoading
    || Boolean(shiftSummaryError)
    || !shiftSummaryData;
  const summary = shiftReportUnavailable ? {} : shiftSummaryData;
  const tables = Array.isArray(tableData)
    ? tableData
    : Array.isArray(tableData?.tables)
      ? tableData.tables
      : [];
  const managerShifts = Array.isArray(managerShiftData?.shifts) ? managerShiftData.shifts : [];
  const selectedManagerShifts = managerShifts.filter((shift) => (
    dataShift === 'both'
      ? (shift.period === 'night' && shift.date < managerShiftDates.to)
        || (shift.period === 'morning' && shift.date > managerShiftDates.from)
      : shift.period === dataShift
  ));
  const managerShiftWorking = selectedManagerShifts.filter((shift) => shift.status === 'working').length;
  const managerShiftScheduled = selectedManagerShifts.filter(
    (shift) => ['scheduled', 'upcoming', 'starting'].includes(shift.status)
  ).length;
  const managerShiftAttention = selectedManagerShifts.filter(
    (shift) => ['late'].includes(shift.status)
  ).length;
  const recent = Array.isArray(summary.recent) ? summary.recent : [];
  const lowStock = Array.isArray(alerts.lowStock) ? alerts.lowStock : [];
  const topDishes = Array.isArray(summary.topDishes) ? summary.topDishes : [];
  const weekDaily = Array.isArray(summary.daily) ? summary.daily : [];
  const hourly = Array.isArray(summary.hourly) ? summary.hourly : [];

  const occupied = tables.filter(
    (t) => t.status === 'occupied' || t.status === 'billing_pending'
  ).length;
  const available = tables.filter((t) => t.status === 'available').length;
  const reserved = tables.filter((t) => t.status === 'reserved').length;
  const cleaning = tables.filter((t) => t.status === 'cleaning').length;
  const floorPct = tables.length ? Math.round((occupied / tables.length) * 100) : 0;
  const lowStockCount = num(alerts.lowStockCount, lowStock.length);
  const billRequests = num(live.billRequests);
  const pendingBills = num(live.pendingBills);
  const alertCount = lowStockCount + billRequests;
  const kitchen = summary.kitchen || {};
  const onTime = Math.max(0, Math.min(100, Math.round(num(kitchen.onTimePct))));
  const avgPrep = num(kitchen.avgPrep);
  const byMethod = summary.byMethod || {};
  const paymentRows = PAYMENTS
    .map(([key, label, color]) => ({
      key,
      label,
      color,
      value: num(byMethod[key]),
    }))
    .filter((row) => row.value !== 0);
  const paymentTotal = paymentRows.reduce((sum, row) => sum + row.value, 0);
  const maxDishQty = Math.max(...topDishes.map((dish) => num(dish.qty)), 1);

  const points = useMemo(() => {
    if (range === 'week') {
      const source = weekDaily.length
        ? weekDaily
        : Array.from({ length: 7 }, () => null);
      return source.map((row) => ({
        label: row?.date ? shortDate(row.date) : '—',
        revenue: num(row?.revenue),
        orders: num(row?.orders),
      }));
    }

    const map = new Map(hourly.map((row) => [num(row.hour), row]));
    const hours = Array.isArray(summary.shiftHours) ? summary.shiftHours : [];
    return hours.map((hour) => {
      const row = map.get(hour);
      return {
        label: hourLabel(hour),
        revenue: num(row?.revenue),
        orders: num(row?.orders),
      };
    });
  }, [range, weekDaily, hourly, summary.shiftHours]);

  const rangeOrders = num(summary.orders);
  const rangeRevenue = num(summary.revenue);
  const rangeAvg = rangeOrders ? rangeRevenue / rangeOrders : 0;
  const rangeDelta = summary.revenueChange;
  const rangeFoot = `${dataShiftLabel} shift · ${range === 'week' ? '7 scheduled days' : dataShift === 'night' ? 'Previous completed shift' : dataShift === 'both' ? 'Today + previous night' : 'Today'}`;
  const peak = points.reduce(
    (best, point) => point.revenue > best.revenue ? point : best,
    points[0] || { label: '—', revenue: 0 }
  );
  const q = query.trim().toLowerCase();
  const visibleRecent = recent.filter(
    (order) => !q || [
      order.code,
      order.table,
      order.waiter,
      order.type,
      order.status,
    ].filter(Boolean).join(' ').toLowerCase().includes(q)
  );
  const updated = dash?.asOf ? Date.parse(dash.asOf) : NaN;
  const updatedLabel = Number.isFinite(updated) ? clock(updated) : '';
  const dateLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([
      reloadDash(),
      reloadTables(),
      reloadManagerShifts(),
      reloadShiftSummary(),
    ]);
    setRefreshing(false);
  };

  if (loading && !dash) {
    return (
      <div className="ov-loading">
        <span className="ov-loader" />
        Preparing your service overview...
      </div>
    );
  }

  if (!dash || dash.detail) {
    return (
      <div className="ov-loading ov-error">
        <AlertTriangle size={28} />
        <strong>Overview could not load</strong>
        <p>
          {error || dash?.detail || 'Please check the API connection and try again.'}
        </p>
        <button type="button" className="ov-primary" onClick={reloadDash}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="ov-page">
      <header className="ov-hero">
        <div className="ov-hero-copy">
          <span className="ov-kicker"><i />Manager workspace</span>
          <h1>{greeting()}, <em>{user?.first_name || user?.username || 'Manager'}</em></h1>
          <p>
            Here’s how your restaurant is moving today.
            Keep service, team and stock in sync.
          </p>
          <div className="ov-date">
            <CalendarDays size={14} />
            {dateLabel}
            <span />
            Live operations
          </div>
        </div>

        <div className="ov-hero-tools">
          <span className="ov-live">
            <i />
            {updatedLabel ? `Updated ${updatedLabel}` : 'Live now'}
          </span>
          <div>
            <button
              type="button"
              className="ov-icon-button"
              onClick={refresh}
              disabled={refreshing}
              aria-label="Refresh overview"
            >
              <RefreshCw size={17} className={refreshing ? 'ov-spin' : ''} />
            </button>
            <button
              type="button"
              className="ov-icon-button ov-alert-button"
              onClick={() => setAlertsOpen(true)}
              aria-label={`${alertCount} alerts`}
            >
              <Bell size={17} />
              {alertCount > 0 && <b>{alertCount}</b>}
            </button>
            <Link className="ov-gold-button" to="/manager/reports">
              View reports
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        <span className="ov-script">Every detail, in perfect rhythm.</span>
      </header>

      {shiftSummaryError && (
        <div className="ov-shift-report-error" role="alert">
          <AlertTriangle size={16} />
          <span>Shift sales could not load: {shiftSummaryError}</span>
          <button type="button" onClick={reloadShiftSummary}>Retry</button>
        </div>
      )}

      <section className="ov-metrics" aria-label={`${dataShiftLabel} shift sales at a glance`}>
        <Metric
          tone="gold"
          icon={<WalletCards size={23} />}
          label="Revenue"
          value={shiftReportUnavailable ? '—' : inr(rangeRevenue)}
          foot={shiftSummaryLoading ? 'Loading shift sales...' : rangeFoot}
          delta={<Delta value={shiftReportUnavailable ? null : rangeDelta} />}
        />
        <Metric
          tone="green"
          icon={<ShoppingBag size={23} />}
          label="Paid orders"
          value={shiftReportUnavailable ? '—' : rangeOrders}
          foot={range === 'week'
            ? 'Completed this week'
            : `${inr(summary.tax)} tax collected`}
          delta={<span className="ov-delta neutral"><CheckCircle2 size={12} />Settled</span>}
        />
        <Metric
          tone="purple"
          icon={<ReceiptText size={23} />}
          label="Average bill"
          value={shiftReportUnavailable ? '—' : inr(rangeAvg)}
          foot={range === 'week'
            ? 'Per paid order'
            : `${num(summary.discount)} discounts`}
          delta={<span className="ov-delta neutral"><TrendingUp size={12} />Healthy</span>}
        />
        <Metric
          tone="coral"
          icon={<Activity size={23} />}
          label="Live service"
          value={num(live.openOrders)}
          foot={`${pendingBills} pending bills · ${billRequests} requests`}
          delta={<span className="ov-delta up"><i />Active</span>}
        />
      </section>

      <section className="ov-quick" aria-label="Quick actions">
        <span><Sparkles size={15} />Quick actions</span>
        <Link to="/manager/staff">
          <Users size={15} />Team & shifts<ChevronRight size={13} />
        </Link>
        <Link to="/manager/tables-setup">
          <LayoutGrid size={15} />Floor setup<ChevronRight size={13} />
        </Link>
        <Link to="/manager/stock-alerts">
          <PackageOpen size={15} />Stock alerts<ChevronRight size={13} />
        </Link>
        <Link to="/manager/reports">
          <TrendingUp size={15} />Performance<ChevronRight size={13} />
        </Link>
      </section>

      <div className="ov-layout">
        <main className="ov-main">
          <section className="ov-panel ov-trend-panel">
            <PanelHeading eyebrow="Shift revenue" title={`${dataShiftLabel} shift sales`}>
              <p>Paid revenue and order volume, updated automatically.</p>
              <div className="ov-range" aria-label="Chart range">
                <button
                  type="button"
                  className={range === 'today' ? 'on' : ''}
                  onClick={() => setRange('today')}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={range === 'week' ? 'on' : ''}
                  onClick={() => setRange('week')}
                >
                  7 days
                </button>
              </div>
            </PanelHeading>

            <div className="ov-chart-summary">
              <div>
                <strong>{shiftReportUnavailable ? '—' : inr(rangeRevenue)}</strong>
                <Delta value={shiftReportUnavailable ? null : rangeDelta} />
              </div>
              <span>
                Peak: <b>{shiftReportUnavailable ? '—' : peak.label}</b>
                {!shiftReportUnavailable && ` · ${inr(peak.revenue)}`}
              </span>
            </div>

            {shiftReportUnavailable ? (
              <div className="ov-inline-empty">
                <span>
                  {shiftSummaryLoading
                    ? 'Loading selected shift sales...'
                    : 'Shift sales are unavailable.'}
                </span>
              </div>
            ) : (
              <TrendChart points={points} />
            )}

            <div className="ov-chart-foot">
              <span><i />Revenue</span>
              <small>
                {range === 'today'
                  ? `${dataShiftLabel} shift hours${['night', 'both'].includes(dataShift) ? ' · includes after midnight' : ''}`
                  : 'Daily performance · last 7 days'}
              </small>
            </div>
          </section>

          <section className="ov-panel ov-orders-panel">
            <PanelHeading
              eyebrow="Order pulse"
              title="Recent activity"
              action={
                <Link className="ov-text-link" to="/manager/reports">
                  All reports<ArrowRight size={13} />
                </Link>
              }
            >
              <label className="ov-search">
                <Search size={14} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search orders..."
                  aria-label="Search recent orders"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </label>
            </PanelHeading>

            <div className="ov-table-wrap">
              <table className="ov-orders">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Service</th>
                    <th>Status</th>
                    <th>Amount</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRecent.slice(0, 6).map((order) => (
                    <tr key={order.id || order.code}>
                      <td>
                        <b>{order.code || `#${order.id}`}</b>
                        <small>{order.waiter || 'Team'}</small>
                      </td>
                      <td>{where(order)}</td>
                      <td>
                        <span className={`ov-order-status ${order.status}`}>
                          {STATUS[order.status] || order.status || '—'}
                        </span>
                      </td>
                      <td><b>{inr(order.total)}</b></td>
                      <td>{clock(num(order.at))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visibleRecent.length === 0 && (
                <div className="ov-inline-empty">
                  <Coffee size={23} />
                  <span>
                    No matching orders yet.
                  </span>
                </div>
              )}
            </div>
          </section>
          <div className="ov-bottom">
            <section className="ov-panel ov-dishes-panel">
              <PanelHeading
                eyebrow="Guest favourites"
                title={`Top ${dataShiftLabel.toLowerCase()} shift dishes${range === 'week' ? ' · 7 days' : ''}`}
              >
                <div className="ov-dish-list">
                  {topDishes.slice(0, 5).map((dish, index) => (
                    <div className="ov-dish" key={dish.name}>
                      <span className="ov-rank">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <b>{dish.name}</b>
                        <small>{num(dish.qty)} plates · {inr(dish.revenue)}</small>
                        <i
                          style={{
                            '--w': `${(num(dish.qty) / maxDishQty) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {topDishes.length === 0 && (
                    <div className="ov-inline-empty">
                      <UtensilsCrossed size={23} />
                      <span>
                        Dish performance will appear after shift sales.
                      </span>
                    </div>
                  )}
                </div>
              </PanelHeading>
            </section>

            <section className="ov-panel ov-payments-panel">
              <PanelHeading eyebrow="Collections" title="Payment mix">
                <div className="ov-pay-total">
                  <span>
                    Collected · {dataShiftLabel.toLowerCase()} shift{range === 'week' ? ' · 7 days' : ''}
                  </span>
                  <strong>
                    {inr(Object.values(byMethod).reduce((sum, value) => sum + num(value), 0))}
                  </strong>
                </div>

                <div className="ov-pay-list">
                  {paymentRows.map((row) => (
                    <div key={row.key}>
                      <span>
                        <i style={{ background: row.color }} />
                        {row.label}
                        <b>{inr(row.value)}</b>
                      </span>
                      <div>
                        <i
                          style={{
                            width: `${paymentTotal ? Math.abs(row.value / paymentTotal) * 100 : 0}%`,
                            background: row.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {paymentRows.length === 0 && (
                    <div className="ov-inline-empty">
                      <WalletCards size={23} />
                      <span>
                        No payments recorded for this shift.
                      </span>
                    </div>
                  )}
                </div>
              </PanelHeading>
            </section>

            <section className="ov-panel ov-stock-panel">
              <PanelHeading
                eyebrow="Inventory watch"
                title="Stock alerts"
                action={
                  <button
                    type="button"
                    className="ov-text-link"
                    onClick={() => setAlertsOpen(true)}
                  >
                    View all<ArrowRight size={13} />
                  </button>
                }
              >
                <div className="ov-stock-list">
                  {lowStock.slice(0, 4).map((item) => (
                    <div key={item.name}>
                      <span className="ov-stock-icon"><PackageOpen size={16} /></span>
                      <div>
                        <b>{item.name}</b>
                        <small>{num(item.quantity)} {item.unit} remaining</small>
                      </div>
                      <span className={item.out ? 'out' : 'low'}>
                        {item.out ? 'Out' : 'Low'}
                      </span>
                    </div>
                  ))}
                  {lowStock.length === 0 && (
                    <div className="ov-stock-clear">
                      <CheckCircle2 size={30} />
                      <b>Stock levels look healthy</b>
                      <span>No low-stock items need attention.</span>
                    </div>
                  )}
                </div>

                <Link className="ov-panel-link" to="/manager/inventory">
                  Open inventory<ArrowRight size={13} />
                </Link>
              </PanelHeading>
            </section>
          </div>
        </main>

        <aside className="ov-side">
          <section className="ov-panel ov-floor-panel">
            <PanelHeading eyebrow="Floor pulse" title="Table occupancy">
              <div className="ov-floor-body">
                <div
                  className="ov-ring"
                  style={{ '--p': `${floorPct}%` }}
                  role="img"
                  aria-label={`${floorPct}% of tables occupied`}
                >
                  <div>
                    <strong>{floorPct}%</strong>
                    <span>occupied</span>
                  </div>
                </div>

                <div className="ov-floor-counts">
                  <div><i className="occupied" /><span>Occupied</span><b>{occupied}</b></div>
                  <div><i className="available" /><span>Available</span><b>{available}</b></div>
                  <div><i className="reserved" /><span>Reserved</span><b>{reserved}</b></div>
                  <div><i className="cleaning" /><span>Cleaning</span><b>{cleaning}</b></div>
                </div>
              </div>

              <Link className="ov-panel-link" to="/manager/tables-setup">
                Manage floor<ArrowRight size={13} />
              </Link>
            </PanelHeading>
          </section>

          <section className="ov-panel ov-team-panel">
            <PanelHeading
              eyebrow="Manager shifts"
              title="Shift manager"
              action={(
                <div className="ov-manager-shift-actions">
                  <div className="ov-manager-shift-toggle" role="group" aria-label="Select manager shift">
                    <button
                      type="button"
                      className={managerShift === 'morning' ? 'active' : ''}
                      aria-pressed={managerShift === 'morning'}
                      onClick={() => setManagerShift('morning')}
                    >
                      <Sun size={13} />Morning
                    </button>
                    <button
                      type="button"
                      className={managerShift === 'night' ? 'active' : ''}
                      aria-pressed={managerShift === 'night'}
                      onClick={() => setManagerShift('night')}
                    >
                      <Moon size={13} />Night
                    </button>
                  </div>
                  <button
                    type="button"
                    className={`ov-manager-shift-power${managerShiftEnabled ? ' on' : ''}`}
                    aria-label={managerShiftEnabled
                      ? `Show only ${managerShift} shift data`
                      : 'Show both Morning and Night shift data'}
                    aria-pressed={managerShiftEnabled}
                    onClick={() => setManagerShiftVisibility((current) => ({
                      ...current,
                      [managerShift]: !current[managerShift],
                    }))}
                  >
                    <span className="ov-manager-shift-switch" aria-hidden="true"><i /></span>
                    {managerShiftEnabled ? 'ON' : 'OFF'}
                  </button>
                  <Link className="ov-text-link" to="/manager/staff">View team</Link>
                </div>
              )}
            >
              <div className="ov-shift-data-label">
                Showing {dataShiftLabel.toLowerCase()} shift data
              </div>

              <div className="ov-team-summary">
                <span><i className="working" /><b>{managerShiftWorking}</b> working</span>
                <span><i className="scheduled" /><b>{managerShiftScheduled}</b> scheduled</span>
                <span><i className="late" /><b>{managerShiftAttention}</b> attention</span>
              </div>

              <div className="ov-team-list">
                {managerShiftsError ? (
                  <div className="ov-inline-empty">
                    <AlertTriangle size={23} />
                    <span>{managerShiftsError}</span>
                  </div>
                ) : managerShiftsLoading ? (
                  <div className="ov-inline-empty">
                    <span>Loading manager shifts...</span>
                  </div>
                ) : selectedManagerShifts.length ? (
                  selectedManagerShifts.map((shift) => {
                    const tone = shift.status === 'working'
                      ? 'working'
                      : shift.status === 'late'
                        ? 'late'
                        : ['ended', 'completed'].includes(shift.status)
                          ? 'done'
                          : 'scheduled';
                    return (
                      <div className="ov-person" key={shift.id}>
                        <span className="ov-avatar">{initials(shift.user)}</span>
                        <div>
                          <b>{shift.user}</b>
                          <small>
                            {shiftTimeLabel(shift.start)} – {shiftTimeLabel(shift.end)}
                            {shift.overnight ? ' · Overnight' : ''}
                          </small>
                        </div>
                        <span className={`ov-person-state ${tone}`}>
                          {shift.statusLabel}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="ov-inline-empty">
                    <UserCheck size={23} />
                    <span>
                      No manager is scheduled for the selected {dataShift} shift dates.
                    </span>
                  </div>
                )}
              </div>
            </PanelHeading>
          </section>

          <section className="ov-panel ov-ops-panel">
            <PanelHeading eyebrow="Kitchen & cash" title="Service health">
              <div className="ov-health-grid">
                <div>
                  <Timer size={18} />
                  <b>{onTime}%</b>
                  <span>On-time prep</span>
                </div>
                <div>
                  <Clock3 size={18} />
                  <b>{avgPrep ? `${avgPrep}m` : '—'}</b>
                  <span>Avg prep time</span>
                </div>
                <div>
                  <CircleDollarSign size={18} />
                  <b>{pendingBills}</b>
                  <span>Pending bills</span>
                </div>
                <div>
                  <Bell size={18} />
                  <b>{billRequests}</b>
                  <span>Bill requests</span>
                </div>
              </div>
            </PanelHeading>
          </section>
        </aside>
      </div>

      {alertsOpen && (
        <Modal
          title="Service alerts"
          subtitle="Items that need your attention now"
          onClose={() => setAlertsOpen(false)}
          footer={
            <button
              type="button"
              className="ov-primary"
              onClick={() => setAlertsOpen(false)}
            >
              Done
            </button>
          }
        >
          <div className="ov-alerts">
            <div className="ov-alert-group">
              <h3><Bell size={16} />Billing requests</h3>
              {billRequests > 0 ? (
                <div className="ov-alert-row">
                  <span className="ov-alert-icon coral"><ReceiptText size={18} /></span>
                  <div>
                    <b>{billRequests} bill request{billRequests === 1 ? '' : 's'}</b>
                    <small>Guests are waiting for payment.</small>
                  </div>
                  <Link to="/manager/reports">
                    Review<ChevronRight size={13} />
                  </Link>
                </div>
              ) : (
                <p className="ov-clear-note">
                  <CheckCircle2 size={15} />No pending bill requests.
                </p>
              )}
            </div>

            <div className="ov-alert-group">
              <h3><PackageOpen size={16} />Low stock · {lowStockCount}</h3>
              {lowStock.length ? lowStock.map((item) => (
                <div className="ov-alert-row" key={item.name}>
                  <span className="ov-alert-icon gold"><PackageOpen size={18} /></span>
                  <div>
                    <b>{item.name}</b>
                    <small>{num(item.quantity)} {item.unit} remaining</small>
                  </div>
                  <span className={item.out ? 'out' : 'low'}>
                    {item.out ? 'Out of stock' : 'Low stock'}
                  </span>
                </div>
              )) : (
                <p className="ov-clear-note">
                  <CheckCircle2 size={15} />Inventory is in good shape.
                </p>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}