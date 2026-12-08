// frontend/src/pages/kitchen/LiveOrders.jsx
import './LiveOrders.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, ChefHat, ChevronDown, Clock, Coffee, Flame, Plus,
  Search, Timer, Users, UtensilsCrossed, X,
} from 'lucide-react';
import { useOrders } from '../../hooks/useOrders.js';
import { errorMessage } from '../../services/api.js';
import { clock, elapsed, itemExtras, STATIONS, where } from '../../utils/format.js';
import { lateness } from './parts.jsx';

const LIVE = ['new', 'accepted', 'preparing', 'ready'];
const TABS = [
  ['all', 'All Orders'],
  ['accepted', 'Accepted'],
  ['preparing', 'Preparing'],
  ['ready', 'Ready'],
];
const STATUS_LABEL = { new: 'New', accepted: 'Accepted', preparing: 'In Progress', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' };
const ITEM_LABEL = { pending: 'Pending', preparing: 'Preparing', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' };
const ACTION_LABEL = { new: 'Accept Order', accepted: 'Start Preparing', preparing: 'Mark as Ready', ready: 'Mark as Served' };
const TYPE_LABEL = { dine_in: 'Dine In', takeaway: 'Takeaway', delivery: 'Delivery' };

const THUMB = { grill: Flame, main: UtensilsCrossed, breakfast: ChefHat, beverage: Coffee, dessert: ChefHat };
const orderType = (o) => TYPE_LABEL[o.orderType] || String(o.orderType || '').replace('_', ' ');

export default function LiveOrders() {
  const { orders, loading, setStatus, act } = useOrders(4000);
  const [tab, setTab] = useState('all');
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [openId, setOpenId] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const live = orders.filter((o) => LIVE.includes(o.status));
  const typed = live.filter((o) => type === 'all' || o.orderType === type);
  const count = (s) => typed.filter((o) => o.status === s).length;
  const term = q.trim().toLowerCase();
  const list = typed.filter((o) => (tab === 'all' || o.status === tab)
    && (!term || String(o.kot).includes(term) || where(o).toLowerCase().includes(term) || o.items.some((i) => i.name.toLowerCase().includes(term))));
  const opened = live.find((o) => o.id === openId) || null;

  useEffect(() => {
    if (!openId) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpenId(null); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [openId]);

  useEffect(() => {
    if (openId && !opened) setOpenId(null);
  }, [openId, opened]);

  const advance = async (o) => {
    if (busy) return;
    setErr('');
    setBusy(String(o.id));
    const r = o.status === 'ready'
      ? await act(`orders/${o.id}/serve/`, {})
      : await setStatus(o.id, o.status === 'new' ? 'accepted' : o.status === 'accepted' ? 'preparing' : 'ready');
    setBusy('');
    if (!r.ok) { setErr(errorMessage(r.data)); return; }
    if (o.status === 'ready') setOpenId(null);
  };

  const cancelDish = async (o, i) => {
    const reason = window.prompt(`Reason to cancel ${i.name}?`);
    if (reason === null) return;
    if (reason.trim().length < 5) { setErr('Enter at least 5 characters for the reason.'); return; }
    setErr('');
    setBusy(`cancel-${i.lineId}`);
    const r = await act(`orders/${o.id}/items/${i.lineId}/status/`, { status: 'cancelled', reason: reason.trim() });
    setBusy('');
    if (!r.ok) setErr(errorMessage(r.data));
  };

  return (
    <div className="lk-page">
      <header className="lk-head">
        <div className="lk-head-title">
          <span className="lk-plus"><Plus size={21} strokeWidth={2.6} /></span>
          <div>
            <h1>Live Kitchen Orders</h1>
            <p>Real-time tickets from the floor. Accept and start preparation.</p>
          </div>
        </div>
        <label className="lk-select">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by order type">
            <option value="all">All Order Types</option>
            <option value="dine_in">Dine In</option>
            <option value="takeaway">Takeaway</option>
            <option value="delivery">Delivery</option>
          </select>
          <ChevronDown size={15} />
        </label>
      </header>

      <div className="lk-toolbar">
        <div className="lk-tabs" role="tablist" aria-label="Order status">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`lk-tab ${tab === key ? 'is-on' : ''}`}
              onClick={() => setTab(key)}
            >
              {label} <span>({key === 'all' ? typed.length : count(key)})</span>
            </button>
          ))}
        </div>
        <div className="lk-search">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search KOT, table or item..." aria-label="Search orders" />
          {q && <button type="button" className="lk-search-x" onClick={() => setQ('')} aria-label="Clear search"><X size={13} /></button>}
        </div>
      </div>

      {err && <div className="lk-alert" role="alert">{err}</div>}

      {loading && !live.length ? (
        <div className="lk-loading"><span />Loading tickets...</div>
      ) : list.length === 0 ? (
        <div className="lk-empty">
          <span><ChefHat size={26} /></span>
          <h3>No tickets here</h3>
          <p>New orders from the floor will appear on this board automatically.</p>
        </div>
      ) : (
        <div className="lk-grid">
          {list.map((o) => {
            const { late, over } = lateness(o, now);
            const isLate = late && o.status !== 'ready';
            return (
              <article key={o.id} className={`lk-card lk-card--${o.status} ${isLate ? 'is-late' : ''} ${o.onHold ? 'is-hold' : ''}`}>
                <div className="lk-card-head">
                  <div>
                    <h2>KOT #{o.kot}</h2>
                    <p>{where(o)} <i /> {orderType(o)}</p>
                  </div>
                  <span className={`lk-pill lk-pill--${o.status}`}>{STATUS_LABEL[o.status]}</span>
                </div>

                <div className="lk-meta">
                  <span><Clock size={13} /> {clock(o.createdAt)}</span>
                  <span className={isLate ? 'is-late' : ''}>
                    <Timer size={13} /> {elapsed(o.createdAt, now)} ago{isLate ? ` · ${over}m late` : ''}
                  </span>
                </div>

                {o.onHold && <div className="lk-hold">On hold — resume from ticket details</div>}

                <div className="lk-items">
                  {o.items.map((i) => (
                    <div key={i.lineId} className={`lk-item ${i.status === 'cancelled' ? 'is-cancelled' : ''}`}>
                      <span className="lk-qty">{i.qty}×</span>
                      <div className="lk-item-main">
                        <b>{i.name}</b>
                        {itemExtras(i) && <small>{itemExtras(i)}</small>}
                        {i.note && <em>Note: {i.note}</em>}
                      </div>
                      <span className={`lk-item-status is-${i.status}`}>{ITEM_LABEL[i.status] || i.status}</span>
                      {['pending', 'preparing', 'ready'].includes(i.status) && (
                        <button
                          type="button"
                          className="lk-remove"
                          title={`Cancel ${i.name}`}
                          aria-label={`Cancel ${i.name}`}
                          disabled={busy === `cancel-${i.lineId}`}
                          onClick={() => cancelDish(o, i)}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {o.notes && (
                  <div className="lk-notes">
                    <b>Customer Notes</b>
                    <p>{o.notes}</p>
                  </div>
                )}

                <div className="lk-card-foot">
                  <button type="button" className="lk-details" onClick={() => setOpenId(o.id)}>
                    View Details <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="lk-go"
                    disabled={o.onHold || busy === String(o.id)}
                    onClick={() => advance(o)}
                  >
                    {busy === String(o.id) ? 'Updating...' : ACTION_LABEL[o.status]}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {opened && (
        <div className="lk-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpenId(null); }}>
          <div className="lk-modal" role="dialog" aria-modal="true" aria-label={`Ticket details KOT ${opened.kot}`}>
            <div className="lk-modal-head">
              <div>
                <div className="lk-modal-title">
                  <h2>Ticket Details</h2>
                  <span className={`lk-pill lk-pill--${opened.status}`}>{STATUS_LABEL[opened.status]}</span>
                </div>
                <p>KOT #{opened.kot} <i /> {where(opened)} <i /> {orderType(opened)}</p>
              </div>
              <button type="button" className="lk-x" onClick={() => setOpenId(null)} aria-label="Close"><X size={17} /></button>
            </div>

            <div className="lk-modal-body">
              <div className="lk-info-grid">
                <div className="lk-info">
                  <span><UtensilsCrossed size={17} /></span>
                  <div><small>Table</small><b>{where(opened)}</b></div>
                </div>
                <div className="lk-info">
                  <span><ChefHat size={17} /></span>
                  <div><small>Dining</small><b>{orderType(opened)}</b></div>
                </div>
                <div className="lk-info">
                  <span><Users size={17} /></span>
                  <div><small>Guests</small><b>{opened.guests} {opened.guests === 1 ? 'Guest' : 'Guests'}</b></div>
                </div>
              </div>

              <Steps o={opened} />

              <div className="lk-section-head">
                <h3>Order Items</h3>
                <span>{opened.items.reduce((s, i) => s + i.qty, 0)} items</span>
              </div>

              <div className="lk-mitems">
                {opened.items.map((i) => {
                  const Icon = THUMB[i.station] || UtensilsCrossed;
                  return (
                    <div key={i.lineId} className="lk-mitem">
                      <span className={`lk-thumb is-${i.station || 'main'}`}><Icon size={20} /></span>
                      <div className="lk-mitem-main">
                        <b>{i.name}</b>
                        {itemExtras(i) && <small>{itemExtras(i)}</small>}
                        <div className="lk-tags">
                          <span className="lk-tag">{STATIONS[i.station] || i.station || 'Kitchen'}</span>
                          <span className={`lk-tag is-${i.status}`}>{ITEM_LABEL[i.status] || i.status}</span>
                        </div>
                      </div>
                      <div className="lk-mqty"><small>Qty</small><b>{i.qty}</b></div>
                    </div>
                  );
                })}
              </div>

              <SpecialNotes o={opened} />
            </div>

            <div className="lk-modal-foot">
              <Link className="lk-details is-solid" to={`/kitchen/ticket/${opened.id}`}>
                View Details <ArrowRight size={14} />
              </Link>
              <button
                type="button"
                className="lk-go is-big"
                disabled={opened.onHold || opened.status !== 'ready' || busy === String(opened.id)}
                onClick={() => advance(opened)}
              >
                <Check size={16} /> {busy === String(opened.id) ? 'Updating...' : 'Mark as Served'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Steps({ o }) {
  const eventTime = (word) => {
    const e = (o.events || []).find((x) => String(x.action).toLowerCase().includes(word));
    return e ? clock(e.at) : '';
  };
  const stage = { new: 1, accepted: 2, preparing: 3, ready: 4 }[o.status] || 0;
  const steps = [
    ['Received', clock(o.createdAt)],
    ['Accepted', o.acceptedAt ? clock(o.acceptedAt) : eventTime('accept')],
    ['In Progress', eventTime('prepar') || eventTime('start')],
    ['Ready', eventTime('ready')],
  ];
  return (
    <div className="lk-steps">
      {steps.map(([label, time], idx) => (
        <div key={label} className={`lk-step ${idx < stage ? 'is-reached' : ''} ${idx === stage - 1 ? 'is-current' : ''}`}>
          <span className="lk-dot">{idx < stage ? <Check size={13} /> : idx + 1}</span>
          <b>{label}</b>
          <small>{time || '—'}</small>
        </div>
      ))}
    </div>
  );
}

function SpecialNotes({ o }) {
  const notes = [
    o.notes ? { name: 'Order', text: o.notes } : null,
    ...o.items.filter((i) => i.note).map((i) => ({ name: i.name, text: i.note })),
  ].filter(Boolean);
  return (
    <div className="lk-special">
      <b>Special Instructions</b>
      {notes.length
        ? notes.map((n) => <p key={`${n.name}-${n.text}`}><strong>{n.name}:</strong> {n.text}</p>)
        : <p>No special instructions on this ticket.</p>}
    </div>
  );
}