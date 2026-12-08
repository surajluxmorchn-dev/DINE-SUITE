import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
  UtensilsCrossed,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { clock, inr, longDate, shortDate } from '../../utils/format.js';
import './OwnerView.css';

const CHART_COLORS = ['#9a6a3a', '#c99b64', '#7f9477', '#d8b88f', '#6f5542'];

function Delta({ value }) {
  if (value === null || value === undefined) {
    return <span className="owner-delta neutral">No comparison</span>;
  }

  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;

  return (
    <span className={`owner-delta ${up ? 'positive' : 'negative'}`}>
      <Icon size={13} aria-hidden="true" />
      {Math.abs(value)}%
    </span>
  );
}

function KpiCard({ icon: Icon, label, value, hint, tone = 'sand', delta }) {
  return (
    <article className={`owner-kpi ${tone}`}>
      <div className="owner-kpi-top">
        <span className="owner-kpi-icon"><Icon size={19} aria-hidden="true" /></span>
        {delta !== undefined ? <Delta value={delta} /> : null}
      </div>
      <p>{label}</p>
      <strong>{value}</strong>
      <span className="owner-kpi-hint">{hint}</span>
    </article>
  );
}

function RevenueBars({ daily }) {
  const max = Math.max(...daily.map((day) => day.revenue), 1);
  const hasSales = daily.some((day) => day.revenue > 0);

  if (!hasSales) {
    return <div className="owner-empty">No revenue recorded in the last 7 days.</div>;
  }

  return (
    <div className="owner-bars" role="img" aria-label="Revenue for the last seven days">
      {daily.map((day, index) => (
        <div className="owner-bar-column" key={day.date}>
          <span className="owner-bar-value">{inr(day.revenue)}</span>
          <div className="owner-bar-track">
            <span
              className={`owner-bar-fill${index === daily.length - 1 ? ' today' : ''}`}
              style={{ height: `${Math.max((day.revenue / max) * 100, day.revenue > 0 ? 4 : 0)}%` }}
              title={`${shortDate(day.date)}: ${inr(day.revenue)}`}
            />
          </div>
          <span className="owner-bar-label">{shortDate(day.date)}</span>
        </div>
      ))}
    </div>
  );
}

function CategoryMix({ categories }) {
  if (categories.length === 0) {
    return <div className="owner-empty">No category sales yet.</div>;
  }

  const total = categories.reduce((sum, item) => sum + item.revenue, 0);
  let cursor = 0;
  const stops = categories.slice(0, 5).map((item, index) => {
    const from = cursor;
    cursor += total ? (item.revenue / total) * 100 : 0;
    return `${CHART_COLORS[index % CHART_COLORS.length]} ${from.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });

  return (
    <div className="owner-category-content">
      <div
        className="owner-donut"
        style={{ background: `conic-gradient(${stops.join(', ')})` }}
        role="img"
        aria-label="Sales share by category"
      >
        <div>
          <span>7-day sales</span>
          <strong>{inr(total)}</strong>
        </div>
      </div>
      <ul className="owner-category-list">
        {categories.slice(0, 5).map((item, index) => (
          <li key={item.name}>
            <i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} aria-hidden="true" />
            <span>{item.name}</span>
            <b>{total ? Math.round((item.revenue / total) * 100) : 0}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrderStatus({ status }) {
  const tone = ['paid', 'completed'].includes(status)
    ? 'success'
    : ['cancelled', 'rejected'].includes(status)
      ? 'danger'
      : ['ready', 'served'].includes(status)
        ? 'ready'
        : 'active';

  return (
    <span className={`owner-status ${tone}`}>
      <i aria-hidden="true" />
      {String(status || 'new').replace(/_/g, ' ')}
    </span>
  );
}

export default function OwnerView() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('reports/dashboard/', { poll: 15000 });

  if (loading && !data) {
    return <div className="owner-view owner-loading">Loading owner dashboard…</div>;
  }

  if (!data) {
    return (
      <div className="owner-view owner-loading">
        <AlertTriangle size={22} aria-hidden="true" />
        <p>{error || 'Could not load the owner dashboard.'}</p>
        <button type="button" onClick={reload}>Try again</button>
      </div>
    );
  }

  const { today, live, alerts, week } = data;
  const firstName = user?.first_name || user?.username || 'Owner';
  const base = `/${user?.role || 'owner'}`;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const hasAttention = alerts.lowStockCount > 0 || live.billRequests > 0;
  const topDishes = week.topDishes.slice(0, 5);

  return (
    <div className="owner-view">
      <section className="owner-hero">
        <div className="owner-hero-copy">
          <span className="owner-eyebrow">LUX CAFE OWNER DESK</span>
          <h1>{greeting}, {firstName}.</h1>
          <p>A clear view of today’s sales, service and restaurant health.</p>
          <div className="owner-hero-meta">
            <span><CalendarDays size={14} aria-hidden="true" /> {longDate()}</span>
            <span><Clock3 size={14} aria-hidden="true" /> Updated {clock(Date.parse(data.asOf))}</span>
          </div>
        </div>
        <div className="owner-hero-actions">
          <button type="button" className="owner-refresh" onClick={reload} disabled={loading}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
          <Link to={`${base}/complaints`} className="owner-refresh">
            <BellRing size={16} aria-hidden="true" /> Complaint inbox
          </Link>
          <Link to={`${base}/users`} className="owner-primary-link">
            Manage users <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="owner-kpis" aria-label="Today at a glance">
        <KpiCard
          icon={Banknote}
          label="Today's revenue"
          value={inr(today.revenue)}
          hint="Compared with yesterday"
          delta={today.revenueChange}
          tone="sand"
        />
        <KpiCard
          icon={ReceiptText}
          label="Paid orders"
          value={today.orders.toLocaleString('en-IN')}
          hint="Orders completed today"
          delta={data.ordersChange}
          tone="sage"
        />
        <KpiCard
          icon={ShoppingBag}
          label="Average bill"
          value={inr(today.avgBill)}
          hint="Across paid bills today"
          tone="cream"
        />
      </section>

      <div className="owner-grid">
        <section className="owner-card owner-revenue-card">
          <div className="owner-card-head">
            <div>
              <span className="owner-card-kicker">Performance</span>
              <h2>Revenue this week</h2>
            </div>
            <div className="owner-week-total">
              <span>7-day total</span>
              <strong>{inr(week.revenue)}</strong>
            </div>
          </div>
          <RevenueBars daily={week.daily} />
        </section>

        <section className="owner-card owner-attention-card">
          <div className="owner-card-head">
            <div>
              <span className="owner-card-kicker">Action centre</span>
              <h2>Needs attention</h2>
            </div>
            <span className={`owner-count${hasAttention ? ' has-items' : ''}`}>{hasAttention ? alerts.lowStockCount + live.billRequests : 0}</span>
          </div>
          {!hasAttention ? (
            <div className="owner-all-clear">
              <span><CheckCircle2 size={24} aria-hidden="true" /></span>
              <div><strong>Everything looks good</strong><p>No low-stock items or pending bill requests.</p></div>
            </div>
          ) : (
            <div className="owner-alert-list">
              {alerts.lowStock.map((item) => (
                <div className={`owner-alert${item.out ? ' urgent' : ''}`} key={item.name}>
                  <span className="owner-alert-icon"><Package size={17} aria-hidden="true" /></span>
                  <div>
                    <strong>{item.name}</strong>
                    <span>{item.out ? 'Out of stock' : `Low stock · ${item.quantity} ${item.unit}`}</span>
                  </div>
                </div>
              ))}
              {live.billRequests > 0 ? (
                <div className="owner-alert bill">
                  <span className="owner-alert-icon"><ReceiptText size={17} aria-hidden="true" /></span>
                  <div>
                    <strong>Bill requested</strong>
                    <span>{live.billRequests} table{live.billRequests === 1 ? '' : 's'} waiting for payment</span>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>

        <section className="owner-card owner-menu-card">
          <div className="owner-card-head">
            <div>
              <span className="owner-card-kicker">Menu insights</span>
              <h2>Top-selling dishes</h2>
            </div>
            <span className="owner-card-note">Last 7 days</span>
          </div>
          {topDishes.length === 0 ? (
            <div className="owner-empty">No dish sales recorded yet.</div>
          ) : (
            <ol className="owner-dish-list">
              {topDishes.map((dish, index) => (
                <li key={dish.name}>
                  <span className="owner-rank">{String(index + 1).padStart(2, '0')}</span>
                  <div className="owner-dish-info">
                    <div><strong>{dish.name}</strong><span>{inr(dish.revenue)}</span></div>
                    <div className="owner-dish-track">
                      <span style={{ width: `${Math.max((dish.qty / Math.max(topDishes[0].qty, 1)) * 100, 5)}%` }} />
                    </div>
                  </div>
                  <b>{dish.qty}<small> sold</small></b>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="owner-card owner-category-card">
          <div className="owner-card-head">
            <div>
              <span className="owner-card-kicker">Sales mix</span>
              <h2>Category contribution</h2>
            </div>
            <TrendingUp size={18} aria-hidden="true" />
          </div>
          <CategoryMix categories={week.categories} />
        </section>

        <section className="owner-card owner-orders-card">
          <div className="owner-card-head">
            <div>
              <span className="owner-card-kicker">Activity</span>
              <h2>Recent orders</h2>
            </div>
            <span className="owner-card-note">Latest {data.recent.length}</span>
          </div>
          {data.recent.length === 0 ? (
            <div className="owner-empty">No recent orders yet.</div>
          ) : (
            <div className="owner-table-wrap">
              <table className="owner-orders-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Location</th>
                    <th>Waiter</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((order) => (
                    <tr key={order.id}>
                      <td><strong>{order.code}</strong></td>
                      <td>{order.table ? `Table ${order.table}` : order.type === 'takeaway' ? 'Takeaway' : 'Delivery'}</td>
                      <td>{order.waiter}</td>
                      <td className="owner-amount">{inr(order.total)}</td>
                      <td><OrderStatus status={order.status} /></td>
                      <td>{clock(order.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <footer className="owner-footer">
        <span><UtensilsCrossed size={14} aria-hidden="true" /> LUX CAFE</span>
        <span><Users size={14} aria-hidden="true" /> Owner workspace</span>
      </footer>
    </div>
  );
}
