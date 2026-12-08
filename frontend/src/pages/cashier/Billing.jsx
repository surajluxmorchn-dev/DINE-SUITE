import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Banknote,
  BellRing,
  CalendarDays,
  ChefHat,
  CreditCard,
  Plus,
  Smartphone,
} from 'lucide-react';
import { useBills } from '../../hooks/useBills.js';
import { inr, longDate } from '../../utils/format.js';
import './Billing.css';

const TABS = [['open', 'Pending'], ['paid', 'Paid'], ['cancelled', 'Cancelled']];
const CHIP = { open: ['Unpaid', 'warn'], paid: ['Paid', 'ok'], cancelled: ['Cancelled', 'bad'] };
const EMPTY = {
  open: ['No pending bills yet', 'Open a bill from the floor or add items to a new order — it will appear here the moment it reaches the counter.'],
  paid: ['No paid bills yet', 'Settled receipts for today will be listed here.'],
  cancelled: ['No cancelled bills', 'Cancelled bills and refunds for today will be listed here.'],
};

const trackGlow = (event) => {
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  el.style.setProperty('--my', `${event.clientY - rect.top}px`);
};

function ReceiptArt() {
  return (
    <svg width="54" height="54" viewBox="0 0 54 54" fill="none" aria-hidden="true">
      <path d="M17 8h20a3 3 0 0 1 3 3v33.5l-4.3-2.9-3.9 2.9-3.9-2.9-3.9 2.9-3.9-2.9-3.2 2.9V11a3 3 0 0 1 3-3Z" stroke="#b98f4e" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M21 18h12M21 24h12M21 30h7" stroke="#c9a26a" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="34" cy="33" r="5.6" fill="#f6ecdb" stroke="#b98f4e" strokeWidth="1.3" />
      <path d="M31.8 33.1l1.6 1.6 2.9-3" stroke="#b98f4e" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Billing() {
  const { bills, summary, loading } = useBills();
  const [tab, setTab] = useState('open');
  const list = bills.filter((b) => b.status === tab).sort((a, b) => Number(b.order.billRequested) - Number(a.order.billRequested)); // tables asking for the bill first
  const by = summary?.byMethod;
  const [emptyTitle, emptyBody] = EMPTY[tab];

  const mix = [
    { label: 'Cash', Icon: Banknote, value: by ? inr(by.cash) : '–' },
    { label: 'UPI', Icon: Smartphone, value: by ? inr(by.upi) : '–' },
    { label: 'Card', Icon: CreditCard, value: by ? inr(by.card) : '–' },
  ];

  return (
    <div className="b-page">
      <header className="b-mast">
        <div>
          <span className="b-kicker">Front desk · Cashier</span>
          <h1>Billing &amp; Invoicing</h1>
          <p>Collect payments, add items to open bills and cancel bills with authorization.</p>
        </div>
        <div className="b-mast-actions">
          <span className="b-date">
            <CalendarDays size={15} />
            {longDate()}
          </span>
          {/* <Link to="/cashier/add-items" className="b-add">
            <Plus size={15} />
            Add items
          </Link> */}
        </div>
      </header>

      <section className="b-day">
        <article className="b-collected b-glow" onPointerMove={trackGlow}>
          <div className="b-col-head">
            <span>Collected today</span>
            <span className="b-live"><i />Live</span>
          </div>
          <div className="b-amount">
            <small>₹</small>
            {summary ? inr(summary.collected).slice(1) : '–'}
          </div>
          <div className="b-split">
            {mix.map(({ label, value }) => (
              <div key={label}>
                <span>{label}</span>
                <b>{value}</b>
              </div>
            ))}
          </div>
        </article>

        <div className="b-counts b-glow" onPointerMove={trackGlow}>
          <div className="b-count">
            <span>Pending bills</span>
            <b>{summary?.pending ?? '–'}</b>
            <em>Awaiting payment</em>
          </div>
          <div className="b-count">
            <span>Paid today</span>
            <b>{summary?.paidToday ?? '–'}</b>
            <em>Receipts issued</em>
          </div>
          <div className="b-count">
            <span>Cancelled today</span>
            <b>{summary?.cancelledToday ?? '–'}</b>
            <em>Voided &amp; refunded</em>
          </div>
        </div>
      </section>

      <div className="b-body">
        <section className="b-ledger b-glow" onPointerMove={trackGlow}>
          <div className="b-ledger-head">
            <div className="b-ledger-title">
              <h2>Bills ledger</h2>
              <span>Today's tickets</span>
            </div>
            <div className="b-tabs" role="tablist" aria-label="Bill status">
              {TABS.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  className={`b-tab ${tab === k ? 'on' : ''}`}
                  onClick={() => setTab(k)}
                >
                  {label} <i>{bills.filter((b) => b.status === k).length}</i>
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="b-empty loading">Loading bills...</div>
          ) : list.length === 0 ? (
            <div className="b-empty">
              <div className="b-art"><ReceiptArt /></div>
              <h3>{emptyTitle}</h3>
              <p>{emptyBody}</p>
              {/* <Link to="/cashier/add-items" className="b-empty-link">
                <Plus size={14} />
                Add items
              </Link> */}
              {tab === 'open' && (
                <span className="b-hint">
                  <BellRing size={12} />
                  Bills appear instantly when a table asks for the bill.
                </span>
              )}
            </div>
          ) : (
            <div className="b-list" role="tabpanel">
              {list.map((b) => {
                const [text, tone] = CHIP[b.status];
                const waiting = b.status === 'open' && (['draft', 'new'].includes(b.order.status) || !b.order.acceptedAt);
                return (
                  <div key={b.id} className="b-bill">
                    <div className="b-bill-main">
                      <b>{b.number}</b>
                      <small>
                        {b.order.orderType === 'dine_in' ? `Table ${b.order.table}` : b.order.label} · {b.order.code} · {b.order.waiterName}
                      </small>
                    </div>
                    <div className="b-bill-state">
                      <span className={`b-chip ${tone}`}>{text}</span>
                      {b.status === 'open' && b.order.billRequested && (
                        <span className="b-chip warn"><BellRing size={11} /> Bill requested</span>
                      )}
                      {waiting && <span className="b-chip warn"><ChefHat size={11} /> Awaiting kitchen</span>}
                      {b.status === 'open' && !waiting && <small>Kitchen: {b.order.status}</small>}
                    </div>
                    <b className="b-bill-amount">{inr(b.total)}</b>
                    <div className="b-acts">
                      {b.status === 'open' && <>
                        {waiting
                          ? <button type="button" className="b-btn locked" disabled>Awaiting kitchen</button>
                          : <Link className="b-btn" to={`/cashier/pay/${b.id}`}>Collect payment</Link>}
                        <Link className="b-btn ghost" to={`/cashier/add-items?order=${b.order.id}`}>Add items</Link>
                        <Link className="b-btn ghost" to={`/cashier/cancel/${b.id}`}>Cancel</Link></>}
                      {b.status === 'paid' && <>
                        <Link className="b-btn ghost" to={`/cashier/pay/${b.id}`}>Receipt</Link>
                        <Link className="b-btn ghost" to={`/cashier/cancel/${b.id}`}>Cancel / refund</Link></>}
                      {b.status === 'cancelled' && <Link className="b-btn ghost" to={`/cashier/cancel/${b.id}`}>View</Link>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <aside className="b-rail">
          <section className="b-rail-card b-glow" onPointerMove={trackGlow}>
            <h4>Payment mix</h4>
            <div className="b-mix">
              {mix.map(({ label, Icon, value }) => (
                <div key={label} className="b-mix-row">
                  <span className="b-mi"><Icon size={15} /></span>
                  <span>{label}</span>
                  <b>{value}</b>
                </div>
              ))}
            </div>
            <span className="b-rail-note">Updates after every collection.</span>
          </section>

          <section className="b-rail-card b-flow b-glow" onPointerMove={trackGlow}>
            <h4>Bill flow</h4>
            <ol className="b-steps">
              <li><span className="b-num">1</span><div><b>Open</b><small>The table requests the bill</small></div></li>
              <li><span className="b-num">2</span><div><b>Settle</b><small>Cash, UPI or card at the counter</small></div></li>
              <li><span className="b-num">3</span><div><b>Receipt</b><small>Print or share the invoice</small></div></li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}