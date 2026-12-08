// frontend/src/pages/kitchen/Stations.jsx
import './Stations.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, ChefHat, Clock, Coffee, Flame, Play, Timer, UtensilsCrossed,
} from 'lucide-react';
import { useOrders } from '../../hooks/useOrders.js';
import { api, errorMessage } from '../../services/api.js';
import { clock, elapsed, itemExtras, STATIONS, where } from '../../utils/format.js';

const OPEN = ['new', 'accepted', 'preparing', 'ready'];
const QUEUE = ['pending', 'preparing', 'ready'];
const LABEL = { pending: 'Pending', preparing: 'Preparing', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' };
const ICONS = { grill: Flame, main: UtensilsCrossed, breakfast: ChefHat, beverage: Coffee, dessert: ChefHat };
const TYPE_LABEL = { dine_in: 'Dine In', takeaway: 'Takeaway', delivery: 'Delivery' };

export default function Stations() {
  const { orders, reload } = useOrders(4000);
  const [station, setStation] = useState('grill');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const openItems = orders.filter((o) => OPEN.includes(o.status))
    .flatMap((o) => o.items.map((i) => ({ o, i })));

  const rows = openItems
    .filter(({ i }) => stationOf(i) === station && QUEUE.includes(i.status))
    .sort((a, b) => a.o.createdAt - b.o.createdAt);

  const active = (key) => openItems.filter(({ i }) => stationOf(i) === key && ['pending', 'preparing'].includes(i.status)).length;
  const total = (key) => openItems.filter(({ i }) => stationOf(i) === key && QUEUE.includes(i.status)).length;
  const pending = rows.filter(({ i }) => i.status === 'pending').length;
  const preparing = rows.filter(({ i }) => i.status === 'preparing').length;
  const ready = rows.filter(({ i }) => i.status === 'ready').length;

  const move = async (o, i, status) => {
    if (busy) return;
    setErr('');
    setBusy(i.lineId);
    const r = await api(`orders/${o.id}/items/${i.lineId}/status/`, { method: 'POST', body: { status } });
    await reload();
    setBusy('');
    if (!r.ok) setErr(errorMessage(r.data));
  };

  const StationIcon = ICONS[station] || ChefHat;

  return (
    <div className="ls-page">
      <header className="ls-head">
        <div className="ls-head-title">
          <span className="ls-mark"><ChefHat size={21} strokeWidth={2.2} /></span>
          <div>
            <h1>Kitchen Stations</h1>
            <p>Each station sees only its own dishes. Start and finish them one by one.</p>
          </div>
        </div>
      </header>

      <nav className="ls-rail" aria-label="Kitchen stations">
        {Object.entries(STATIONS).map(([key, label]) => {
          const Icon = ICONS[key] || ChefHat;
          return (
            <button
              key={key}
              type="button"
              className={`ls-station ${station === key ? 'is-on' : ''}`}
              onClick={() => setStation(key)}
            >
              <span className="ls-station-icon"><Icon size={17} /></span>
              <span className="ls-station-copy"><b>{label}</b><small>{total(key)} on station</small></span>
              <span className="ls-station-count">{active(key)}</span>
            </button>
          );
        })}
      </nav>

      {err && <div className="ls-alert" role="alert">{err}</div>}

      <div className="ls-queue-head">
        <div className="ls-queue-title">
          <span className={`ls-queue-icon is-${station}`}><StationIcon size={19} /></span>
          <div>
            <h2>{STATIONS[station]}</h2>
            <p>{rows.length ? `${rows.length} ${rows.length === 1 ? 'dish' : 'dishes'} in this queue · oldest first` : 'The station is clear right now.'}</p>
          </div>
        </div>
        <div className="ls-metrics" aria-label="Station summary">
          <div><b>{pending}</b><span>To do</span></div>
          <div><b>{preparing}</b><span>Cooking</span></div>
          <div><b>{ready}</b><span>Ready</span></div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="ls-empty">
          <span><StationIcon size={27} /></span>
          <h3>Nothing in {STATIONS[station]} right now</h3>
          <p>New dishes sent to this station will appear here automatically.</p>
        </div>
      ) : (
        <div className="ls-grid">
          {rows.map(({ o, i }) => {
            const mins = Math.floor((now - o.createdAt) / 60000);
            const target = i.targetMin || 10;
            const isLate = i.status !== 'ready' && mins > target;
            return (
              <article key={i.lineId} className={`ls-card is-${i.status} ${isLate ? 'is-late' : ''} ${o.onHold ? 'is-hold' : ''}`}>
                <div className="ls-card-head">
                  <div>
                    <h3>KOT #{o.kot}</h3>
                    <p>{where(o)} <i /> {TYPE_LABEL[o.orderType] || o.orderType}</p>
                  </div>
                  <span className={`ls-pill is-${i.status}`}>{LABEL[i.status] || i.status}</span>
                </div>

                <div className="ls-meta">
                  <span><Clock size={13} /> {clock(o.createdAt)}</span>
                  <span className={isLate ? 'is-late' : ''}>
                    <Timer size={13} /> {elapsed(o.createdAt, now)} ago{isLate ? ` · ${mins - target}m late` : ''}
                  </span>
                </div>

                {o.onHold && <div className="ls-hold">Order on hold — cooking is paused</div>}

                <div className="ls-dish">
                  <span className="ls-qty">{i.qty}×</span>
                  <div>
                    <b>{i.name}</b>
                    {itemExtras(i) && <small>{itemExtras(i)}</small>}
                  </div>
                </div>

                {i.note && (
                  <div className="ls-note">
                    <b>Special Instruction</b>
                    <p>{i.note}</p>
                  </div>
                )}

                <div className="ls-card-foot">
                  <Link className="ls-link" to={`/kitchen/ticket/${o.id}`}>
                    View Ticket <ArrowRight size={14} />
                  </Link>
                  {i.status === 'pending' && (
                    <button type="button" className="ls-go" disabled={o.onHold || busy === i.lineId} onClick={() => move(o, i, 'preparing')}>
                      <Play size={14} /> {busy === i.lineId ? 'Starting...' : 'Start'}
                    </button>
                  )}
                  {i.status === 'preparing' && (
                    <button type="button" className="ls-go" disabled={o.onHold || busy === i.lineId} onClick={() => move(o, i, 'ready')}>
                      <Check size={14} /> {busy === i.lineId ? 'Updating...' : 'Mark Ready'}
                    </button>
                  )}
                  {i.status === 'ready' && (
                    <span className="ls-waiting"><Clock size={13} /> Waiting for waiter</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function stationOf(i) {
  return i.station || 'main';
}