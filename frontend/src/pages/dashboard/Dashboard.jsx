import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Armchair, ArrowRight, ArrowUpRight, BellRing, CalendarDays, CircleDollarSign,
  LayoutDashboard, Package, ReceiptText, Search, ShoppingBag, TrendingUp, Users,
} from 'lucide-react';
import { Empty } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { clock, inr } from '../../utils/format.js';
import './Dashboard.css';

const num = (v, fallback = 0) => {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const TYPE_LABEL = { dine_in: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery' };
const STATUS_LABEL = {
  new: 'New', accepted: 'Accepted', preparing: 'Preparing', ready: 'Ready',
  served: 'Served', billed: 'Billed', paid: 'Paid', cancelled: 'Cancelled', draft: 'Draft',
};
const TYPE_FILTERS = [['all', 'All'], ['dine_in', 'Dine-in'], ['takeaway', 'Takeaway'], ['delivery', 'Delivery']];
const TYPE_COLORS = ['#3b6cff', '#22c7e8', '#ffb020', '#ff5fa2'];
const typeLabel = (t) => TYPE_LABEL[t] || (t ? String(t) : '—');
const statusLabel = (s) => STATUS_LABEL[s] || (s ? String(s) : '—');
const dayLabel = (value, index) => {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index % 7] : date.toLocaleDateString('en-US', { weekday: 'short' });
};

function Delta({ value }) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return <span className={`db-delta${n < 0 ? ' down' : ''}`}>{n >= 0 ? '↗' : '↘'} {Math.abs(n)}%</span>;
}

function Sparkline({ values, color }) {
  const data = values.length > 1 ? values : [values[0] || 0, values[0] || 0];
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const points = data.map((value, index) => `${(index / (data.length - 1)) * 120},${38 - ((value - min) / range) * 30}`).join(' ');
  return (
    <svg className="db-sparkline" viewBox="0 0 120 42" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RevenueBars({ data }) {
  const max = Math.max(...data.map((day) => num(day.revenue)), 1);
  return (
    <div className="db-revenue-bars" aria-label="Daily revenue for the last seven days">
      {data.map((day, index) => {
        const value = num(day.revenue);
        return (
          <div className="db-bar-column" key={day.date || index} style={{ '--delay': `${index * 70}ms` }}>
            <span className="db-bar-tip">{inr(value)}</span>
            <div className="db-bar-track">
              <i className={index === data.length - 1 ? 'current' : ''} style={{ height: `${Math.max(3, (value / max) * 100)}%` }} />
            </div>
            <small>{dayLabel(day.date, index)}</small>
          </div>
        );
      })}
    </div>
  );
}

function ActivityDonut({ data, total }) {
  const sum = data.reduce((acc, item) => acc + item.value, 0);
  const radius = 66;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="db-activity-chart">
      <div className="db-donut">
        <svg viewBox="0 0 180 180" role="img" aria-label={`${total} total orders`}>
          <circle cx="90" cy="90" r={radius} fill="none" stroke="#edf1f7" strokeWidth="19" />
          {sum > 0 && data.map((item) => {
            const length = (item.value / sum) * circumference;
            const segment = (
              <circle
                key={item.label}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth="19"
                strokeLinecap="round"
                strokeDasharray={`${Math.max(length - 5, 0)} ${circumference}`}
                strokeDashoffset={-offset}
                style={{ '--db-dash': `${Math.max(length - 5, 0)} ${circumference}` }}
                transform="rotate(-90 90 90)"
              />
            );
            offset += length;
            return segment;
          })}
        </svg>
        <div className="db-donut-center"><b>{total}</b><span>Total orders</span></div>
      </div>
      <div className="db-donut-legend">
        {data.map((item) => (
          <div key={item.label}>
            <span><i style={{ background: item.color }} />{item.label}</span>
            <b>{item.value}<small>{sum ? Math.round((item.value / sum) * 100) : 0}%</small></b>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard({ title = 'Analytics Overview' }) {
  const { user } = useAuth();
  const { data: d, loading, error } = useApi('reports/dashboard/', { poll: 15000 });
  const { data: menuData } = useApi('menu/');
  const { data: tablesData } = useApi('tables/', { poll: 30000 });

  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  if (loading && !d) return <Empty text="Loading dashboard..." />;
  if (!d || Array.isArray(d) || typeof d !== 'object' || d.detail) {
    return <div className="alert">{error || (d && d.detail) || 'Could not load the dashboard'}</div>;
  }

  const today = d.today && typeof d.today === 'object' ? d.today : {};
  const live = d.live && typeof d.live === 'object' ? d.live : {};
  const alerts = d.alerts && typeof d.alerts === 'object' ? d.alerts : {};
  const week = d.week && typeof d.week === 'object' ? d.week : {};
  const base = `/${user?.role || 'owner'}`;
  const menu = Array.isArray(menuData) ? menuData : Array.isArray(menuData?.items) ? menuData.items : [];
  const tables = Array.isArray(tablesData) ? tablesData : Array.isArray(tablesData?.tables) ? tablesData.tables : [];
  const menuByName = new Map(menu.filter((item) => item && item.name).map((item) => [item.name, item]));
  const tableTotal = tables.length;
  const tableOccupied = tables.filter((table) => table && ['occupied', 'billing_pending'].includes(table.status)).length;
  const tablePct = tableTotal ? Math.round((tableOccupied / tableTotal) * 100) : 0;
  const recent = Array.isArray(d.recent) ? d.recent : [];
  const topDishes = Array.isArray(week.topDishes) ? week.topDishes : [];
  const lowStock = Array.isArray(alerts.lowStock) ? alerts.lowStock : [];
  const lowStockCount = num(alerts.lowStockCount, lowStock.length);
  const daily = Array.isArray(week.daily) && week.daily.length ? week.daily : Array.from({ length: 7 }, (_, index) => ({ date: '', revenue: 0, orders: 0, index }));
  const byType = Array.isArray(today.byType) ? today.byType : [];
  const typeData = ['dine_in', 'takeaway', 'delivery'].map((type, index) => ({
    label: TYPE_LABEL[type],
    value: num(byType.find((item) => item.type === type)?.orders),
    color: TYPE_COLORS[index],
  }));
  const maxDishQty = Math.max(...topDishes.map((dish) => num(dish?.qty)), 1);
  const q = query.trim().toLowerCase();
  const visibleRecent = recent.filter((order) => {
    if (!order) return false;
    const typeOk = filter === 'all' || order.type === filter;
    const queryOk = !q || [order.code, order.table, order.waiter, typeLabel(order.type), statusLabel(order.status)]
      .filter(Boolean).join(' ').toLowerCase().includes(q);
    return typeOk && queryOk;
  });
  const asOfMs = d.asOf ? Date.parse(d.asOf) : NaN;
  const updatedLabel = Number.isFinite(asOfMs) ? clock(asOfMs) : '';
  const revenueSeries = daily.map((day) => num(day.revenue));
  const orderSeries = daily.map((day) => num(day.orders));
  const avgSeries = daily.map((day) => num(day.orders) ? num(day.revenue) / num(day.orders) : 0);
  const activeSeries = Array.from({ length: 7 }, (_, index) => index < recent.length && !['paid', 'cancelled', 'draft'].includes(recent[index]?.status) ? 1 : 0);
  const kpis = [
    { label: 'Total revenue', value: inr(num(today.revenue)), note: 'Gross sales today', delta: today.revenueChange, icon: TrendingUp, color: '#3b6cff', values: revenueSeries },
    { label: 'Orders today', value: num(today.orders), note: 'Completed orders', delta: d.ordersChange, icon: ReceiptText, color: '#16b77a', values: orderSeries },
    { label: 'Avg. order value', value: inr(num(today.avgBill)), note: 'Per completed order', delta: today.avgBillChange, icon: CircleDollarSign, color: '#8b5cf6', values: avgSeries },
    { label: 'Active tables', value: `${tableOccupied}/${tableTotal}`, note: `${tablePct}% of floor occupied`, icon: Armchair, color: '#ff9f43', values: activeSeries },
  ];

  return (
    <div className="db-page owner-overview-page">
      <header className="db-head">
        <div>
          <span className="db-eyebrow"><LayoutDashboard size={14} />Dashboard <i>/</i> Overview</span>
          <h1>{title}</h1>
          <p>Welcome back. Here is what is happening across your restaurant today.</p>
        </div>
        <div className="db-head-actions">
          <span className="db-updated"><i />{updatedLabel ? `Updated ${updatedLabel}` : 'Live data'}</span>
          <Link className="db-head-link" to={`${base}/complaints`}><BellRing size={15} />Complaint inbox</Link>
          <Link className="db-head-link primary" to={`${base}/users`}><Users size={15} />Manage users</Link>
        </div>
      </header>

      {lowStockCount > 0 && (
        <Link className="db-stock-alert" to={`${base}/complaints`}>
          <span><Package size={16} /></span>
          <b>{lowStockCount} inventory {lowStockCount === 1 ? 'item needs' : 'items need'} attention</b>
          <small>{lowStock[0]?.name || 'Review low-stock items'}</small>
          <ArrowRight size={15} />
        </Link>
      )}

      <section className="db-kpi-grid" aria-label="Restaurant key metrics">
        {kpis.map((item, index) => {
          const Icon = item.icon;
          return (
            <article className="db-kpi-card" key={item.label} style={{ '--delay': `${index * 80}ms` }}>
              <div className="db-kpi-head">
                <span className="db-kpi-icon" style={{ color: item.color, background: `${item.color}14` }}><Icon size={19} /></span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </div>
              <span className="db-kpi-label">{item.label}</span>
              <strong>{item.value}</strong>
              <div className="db-kpi-foot">
                <div><Delta value={item.delta} /><small>{item.note}</small></div>
                <Sparkline values={item.values} color={item.color} />
              </div>
            </article>
          );
        })}
      </section>

      <div className="db-main-grid">
        <section className="db-panel db-sales-panel">
          <div className="db-panel-head">
            <div><span>REVENUE OVERVIEW</span><h2>Sales activity</h2></div>
            <span className="db-range"><CalendarDays size={14} />Last 7 days</span>
          </div>
          <div className="db-chart-summary">
            <div><small>Weekly revenue</small><b>{inr(num(week.revenue))}</b></div>
            <span><i />Revenue</span>
          </div>
          <RevenueBars data={daily} />
        </section>

        <section className="db-panel db-activity-panel">
          <div className="db-panel-head">
            <div><span>ORDER MIX</span><h2>Order activity</h2></div>
            <span className="db-range">Today</span>
          </div>
          <ActivityDonut data={typeData} total={num(today.orders)} />
          <div className="db-live-strip">
            <span><i />{num(live.openOrders)} live orders</span>
            <span>{num(live.pendingBills)} pending bills</span>
            <span>{num(live.staffWorking)} staff working</span>
          </div>
        </section>
      </div>

      <div className="db-lower-grid">
        <section className="db-panel db-dishes-panel">
          <div className="db-panel-head">
            <div><span>BEST SELLERS</span><h2>Top dishes</h2></div>
            <span className="db-range">7 days</span>
          </div>
          <div className="db-dish-list">
            {topDishes.length === 0 ? (
              <div className="db-small-empty"><ShoppingBag size={28} /><b>No dish sales yet</b><span>Your best sellers will appear here.</span></div>
            ) : topDishes.slice(0, 5).map((dish, index) => {
              const name = dish?.name ? String(dish.name) : 'Dish';
              const image = menuByName.get(name)?.image;
              return (
                <div className="db-dish-row" key={`${name}-${index}`} style={{ '--delay': `${index * 70}ms` }}>
                  <span className={`db-dish-avatar tone-${index % 4}`}>{image ? <img src={image} alt="" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : name.charAt(0).toUpperCase()}</span>
                  <div className="db-dish-info">
                    <div><b>{name}</b><span>{num(dish.qty)} sold</span></div>
                    <span className="db-dish-track"><i style={{ width: `${Math.max(5, (num(dish.qty) / maxDishQty) * 100)}%` }} /></span>
                  </div>
                  <strong>{inr(num(dish.revenue))}</strong>
                </div>
              );
            })}
          </div>
          <Link className="db-panel-link" to={`${base}/complaints`}>Open operations desk <ArrowRight size={14} /></Link>
        </section>

        <section className="db-panel db-orders-panel">
          <div className="db-panel-head db-orders-head">
            <div><span>LIVE ACTIVITY</span><h2>Recent transactions <em>{visibleRecent.length}</em></h2></div>
            <Link className="db-text-link" to={`${base}/complaints`}>View operations <ArrowUpRight size={14} /></Link>
          </div>
          <div className="db-toolbar">
            <label className="db-search"><Search size={15} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search transactions..." aria-label="Search transactions" /></label>
            <div className="db-chips">
              {TYPE_FILTERS.map(([key, label]) => <button key={key} type="button" className={filter === key ? 'is-on' : ''} onClick={() => setFilter(key)} aria-pressed={filter === key}>{label}</button>)}
            </div>
          </div>
          <div className="db-table-wrap">
            <table className="db-table">
              <thead><tr><th>Order</th><th>Type</th><th>Table</th><th>Status</th><th className="db-amount">Amount</th></tr></thead>
              <tbody>
                {visibleRecent.length === 0 && <tr><td colSpan={5} className="db-empty-row">No transactions match your search.</td></tr>}
                {visibleRecent.map((order, index) => (
                  <tr key={order.id ?? `${order.code || 'order'}-${index}`}>
                    <td><div className="db-cell-main"><span className="db-thumb">{String(order.code || 'O').charAt(0).toUpperCase()}</span><div><b>{order.code || '—'}</b><small>{order.at ? clock(order.at) : 'Recent order'}</small></div></div></td>
                    <td>{typeLabel(order.type)}</td>
                    <td>{order.table ? `T${order.table}` : '—'}</td>
                    <td><span className={`db-pill s-${order.status || 'draft'}`}>{statusLabel(order.status)}</span></td>
                    <td className="db-amount">{inr(num(order.total))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
