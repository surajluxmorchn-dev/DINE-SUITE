// frontend/src/pages/cashier/AddItems.jsx
import './AddItems.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Armchair, CalendarDays, CircleCheck, Copy, IndianRupee, MapPin, Minus, Plus, ReceiptText,
  Search, ShoppingBag, Trash2, Users, UtensilsCrossed,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { useMenu } from '../../hooks/useMenu.js';
import { useOrders } from '../../hooks/useOrders.js';
import { api, errorMessage } from '../../services/api.js';
import { inr, longDate } from '../../utils/format.js';
import pageBg from '../../assets/order-banner.jpg';
import pagePhoto from '../../assets/additems-bg.jpg';

const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/api\/?$/i, '').replace(/\/+$/, '');
const imageSrc = (src) => src && (src.startsWith('http') ? src : `${API_ORIGIN}${src}`);

const isOpen = (o) => !['paid', 'cancelled'].includes(o.status);
// a dish can be on the order twice (different notes): the cashier screen works with the total quantity
const fromOrder = (o) => o.items.reduce((a, i) => ({ ...a, [i.id]: (a[i.id] || 0) + i.qty }), {});

function Thumb({ item, big = false }) {
  return (
    <span className={`cai-thumb${big ? ' big' : ''}`} aria-hidden="true">
      <span className="cai-thumb-fb">{item?.icon || '🍽️'}</span>
      {item?.image && (
        <img src={imageSrc(item.image)} alt="" loading="lazy"
          onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      )}
    </span>
  );
}

export default function AddItems() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { menu, loading } = useMenu();
  const { orders, add } = useOrders();
  const { data: floor } = useApi('tables/');
  const tableList = floor || [];

  const [table, setTable] = useState('');
  const [cart, setCart] = useState({});         // { menuItemId: qty }
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [guests, setGuests] = useState(1);
  const [customer, setCustomer] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const menuRef = useRef(null);
  const billRef = useRef(null);
  const applied = useRef(false);

  const openByTable = useMemo(() => Object.fromEntries(orders.filter(isOpen).map((o) => [String(o.table), o])), [orders]);
  const editing = openByTable[table] || null;   // table already has an open order -> we change its items

  const pick = (t) => {
    setErr('');
    setTable(t);
    const o = openByTable[t];
    if (o) setCart(fromOrder(o));
    else if (editing) setCart({});              // moved away from an order we were editing
  };

  // Opened from the billing list with ?order=ID
  useEffect(() => {
    const id = Number(params.get('order'));
    if (!id || applied.current) return;
    const o = orders.find((x) => x.id === id && isOpen(x));
    if (o) { applied.current = true; setTable(String(o.table)); setCart(fromOrder(o)); }
  }, [orders, params]);

  const cats = ['All', ...new Set(menu.map((m) => m.cat))];
  const shown = menu.filter((m) => (cat === 'All' || m.cat === cat) && m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const byId = Object.fromEntries(menu.map((m) => [m.id, m]));
  const lines = Object.entries(cart).map(([id, qty]) => ({ ...byId[id], qty })).filter((l) => l.name);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const tRow = tableList.find((t) => String(t.number) === String(table));

  const change = (id, d) => setCart((c) => {
    const n = Math.min(20, (c[id] || 0) + d);
    const next = { ...c };
    if (n <= 0) delete next[id]; else next[id] = n;
    return next;
  });

  const remove = (id) => setCart((c) => { const next = { ...c }; delete next[id]; return next; });

  const save = async (goPay) => {
    if (!table) return setErr('Select a table first');
    if (!lines.length) return setErr('Add at least one item');
    setSaving(true); setErr('');
    const items = lines.map((l) => ({ menuItem: l.id, qty: l.qty }));
    const r = editing
      ? await api(`orders/${editing.id}/items/`, { method: 'PUT', body: { items } })
      : await add({ table: Number(table), guests: Number(guests) || 1, customerName: customer, items });
    setSaving(false);
    if (!r.ok) return setErr(errorMessage(r.data));
    nav(goPay ? `/cashier/pay/${r.data.bill.id}` : '/cashier');
  };

  const now = new Date();
  const stamp = `${longDate(now)} · ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
  const chips = [
    { Icon: ReceiptText, label: 'Order no', value: editing ? editing.code : 'New order' },
    { Icon: MapPin, label: 'Table', value: table ? `T${String(table).padStart(2, '0')}` : 'Not selected' },
    { Icon: Armchair, label: 'Seats', value: tRow ? `${tRow.seats} seats` : '—' },
    { Icon: UtensilsCrossed, label: 'Order type', value: 'Dine-in' },
    { Icon: Users, label: 'Guests', value: editing ? editing.guests : (table ? guests : '—') },
    { Icon: ShoppingBag, label: 'Items', value: `${count} qty` },
  ];

  return (
    <div className="cai" style={{ '--cai-photo': `url(${pagePhoto})` }}>
      <div className="cai-head">
        <div>
          <h1>Add items &amp; Quantities</h1>
          <p>Browse categories and add menu items. Choose a table with an open bill to change its items.</p>
        </div>
        <span className="cai-pill"><CalendarDays size={16} />{stamp}</span>
      </div>

      <section className="cai-banner">
        <div className="cai-banner-l">
          <span className="cai-banner-ico"><ReceiptText size={26} strokeWidth={1.7} /></span>
          <div>
            <h2>Order Totals</h2>
            <p>Review items and confirm the amount payable.</p>
          </div>
        </div>
        <div className="cai-banner-pic" aria-hidden="true"><img src={pageBg} alt="" /></div>
      </section>

      <div className="cai-chips">
        {chips.map(({ Icon, label, value }) => (
          <div className="cai-chip" key={label}>
            <Icon size={17} strokeWidth={1.8} />
            <div><span>{label}</span><b>{value}</b></div>
          </div>
        ))}
      </div>

      <div className="cai-cols">
        <div className="cai-main">
          <section className="cai-card">
            <div className="cai-card-head">
              <h2>Order items</h2>
              <span className="cai-count">{lines.length} items · {count} qty</span>
              <button type="button" className="cai-add" onClick={() => menuRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                <Plus size={16} />Add items
              </button>
            </div>

            {lines.length === 0 ? (
              <div className="cai-empty">No items added yet.<small>Pick dishes from the menu below.</small></div>
            ) : (
              <div className="cai-table-wrap">
                <table className="cai-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Qty</th>
                      <th className="num">Unit price (₹)</th>
                      <th className="num">Amount (₹)</th>
                      <th aria-label="Remove" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <div className="cai-item">
                            <Thumb item={l} />
                            <div><b>{l.name}</b><span>{l.cat || 'Menu'}</span></div>
                          </div>
                        </td>
                        <td>
                          <span className="cai-step">
                            <button type="button" onClick={() => change(l.id, -1)} aria-label={`Remove one ${l.name}`}><Minus size={13} /></button>
                            <b>{l.qty}</b>
                            <button type="button" onClick={() => change(l.id, 1)} aria-label={`Add one ${l.name}`}><Plus size={13} /></button>
                          </span>
                        </td>
                        <td className="num">{inr(l.price)}</td>
                        <td className="num"><b>{inr(l.price * l.qty)}</b></td>
                        <td className="act">
                          <button type="button" className="cai-del" onClick={() => remove(l.id)} aria-label={`Remove ${l.name}`}><Trash2 size={16} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {editing ? (
              <div className="cai-lock">
                <CircleCheck size={15} />Editing open bill {editing.code} — guest details stay as they are.
              </div>
            ) : (
              <div className="cai-guest">
                <div className="cai-field">
                  <label htmlFor="cai-customer">Customer name <em>(optional)</em></label>
                  <input id="cai-customer" maxLength={80} value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Guest name" />
                </div>
                <div className="cai-field">
                  <label htmlFor="cai-guests">Guests</label>
                  <input id="cai-guests" type="number" min="1" max="50" value={guests} onChange={(e) => setGuests(e.target.value)} />
                </div>
              </div>
            )}
          </section>

          <section className="cai-card" ref={menuRef}>
            <div className="cai-card-head">
              <h2>Choose from menu</h2>
              <span className="cai-count">{shown.length} dishes</span>
            </div>

            <div className="cai-search">
              <Search size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search menu items..." aria-label="Search menu items" />
            </div>

            <div className="cai-cats">
              {cats.map((c) => (
                <button key={c} type="button" className={`cai-cat${cat === c ? ' on' : ''}`} onClick={() => setCat(c)}>
                  {c === 'All' ? 'All' : c}
                </button>
              ))}
            </div>

            {loading ? <div className="cai-empty">Loading menu...</div> : shown.length === 0 ? <div className="cai-empty">No items match</div> : (
              <div className="cai-dishes">
                {shown.map((m) => (
                  <div key={m.id} className="cai-dish">
                    <Thumb item={m} big />
                    <div className="cai-dish-txt"><b>{m.name}</b><span>{m.cat}</span></div>
                    <div className="cai-dish-foot">
                      <span className="cai-price">{inr(m.price)}</span>
                      {cart[m.id] ? (
                        <span className="cai-step sm">
                          <button type="button" onClick={() => change(m.id, -1)} aria-label={`Remove one ${m.name}`}><Minus size={12} /></button>
                          <b>{cart[m.id]}</b>
                          <button type="button" onClick={() => change(m.id, 1)} aria-label={`Add one ${m.name}`}><Plus size={12} /></button>
                        </span>
                      ) : (
                        <button type="button" className="cai-plus" onClick={() => change(m.id, 1)} aria-label={`Add ${m.name}`}><Plus size={16} /></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="cai-side" ref={billRef}>
          <section className="cai-card bill">
            <div className="cai-bill-head">
              <h2>Bill Calculation</h2>
              <Copy size={17} />
            </div>
            <div className="cai-brow"><span>Subtotal ({lines.length} items)</span><b>{inr(total)}</b></div>
            <div className="cai-brow"><span>Quantity</span><b>{count}</b></div>
            <div className="cai-brow"><span>Discount</span><b className="cai-free">₹0.00</b></div>
            <div className="cai-brow grand"><span>Items total</span><b>{inr(total)}</b></div>
            <p className="cai-note">Service charge and tax are added when the bill is generated.</p>
          </section>

          <section className="cai-card">
            <label className="cai-label" htmlFor="tbl">Table</label>
            <select id="tbl" className="cai-select" value={table} onChange={(e) => pick(e.target.value)}>
              <option value="">Select table</option>
              {tableList.map((t) => (
                <option key={t.number} value={t.number}>
                  Table {t.number} ({t.seats} seats){openByTable[t.number] ? ' – open bill' : ''}
                </option>
              ))}
            </select>
            {editing && <span className="cai-ok"><CircleCheck size={14} />Open bill {editing.code} on this table</span>}
          </section>

          {err && <div className="cai-alert" role="alert">{err}</div>}

          <div className="cai-actions">
            <button type="button" className="cai-btn" disabled={saving} onClick={() => save(true)}>
              {saving ? 'Saving...' : editing ? 'Update & take payment' : 'Save & take payment'}
            </button>
            <button type="button" className="cai-btn light" disabled={saving} onClick={() => save(false)}>
              {editing ? 'Update bill' : 'Save as open bill'}
            </button>
          </div>

          <div className="cai-total">
            <div>
              <span>Total payable</span>
              <b>{inr(total)}</b>
            </div>
            <i className="coin"><IndianRupee size={18} /></i>
          </div>
        </aside>
      </div>

      <button type="button" className={`cai-bar${count ? '' : ' empty'}`} onClick={() => billRef.current?.scrollIntoView({ behavior: 'smooth' })}>
        <span><ShoppingBag size={16} />{count} item{count === 1 ? '' : 's'}</span>
        <b>{inr(total)} · Review</b>
      </button>
    </div>
  );
}