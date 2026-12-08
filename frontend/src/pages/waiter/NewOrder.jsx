import './NewOrder.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Modal from '../../components/Modal.jsx';
import { Card, Empty, PageHeader } from '../../components/ui.jsx';
import { useMenu } from '../../hooks/useMenu.js';
import { useOrders } from '../../hooks/useOrders.js';
import { useTables } from '../../hooks/useTables.js';
import { api, errorMessage } from '../../services/api.js';
import { gstRateLabel, inr, itemExtras, lineGst, lineSubtotal, lineTotal, orderGst, orderTotalWithGst, roundMoney, where } from '../../utils/format.js';

const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/api\/?$/i, '').replace(/\/+$/, '');
const imageSrc = (src) => src && (src.startsWith('http') ? src : `${API_ORIGIN}${src}`);

const TYPES = [['dine_in', 'Dine-in'], ['takeaway', 'Takeaway'], ['delivery', 'Delivery']];
const sigOf = (l) => [l.id, l.variant || '', [...l.addons].sort().join(','), l.note || ''].join('|');
const unitOf = (m, variant, addons) =>
  m.price + (m.variants.find((v) => v.name === variant)?.price || 0)
  + addons.reduce((s, n) => s + (m.addons.find((a) => a.name === n)?.price || 0), 0);
const toPayload = (l) => ({ menuItem: l.id, qty: l.qty, variant: l.variant || '', addons: l.addons, note: l.note || '' });
const fromRow = (i) => ({ id: i.id, name: i.name, variant: i.variant, addons: (i.addons || []).map((a) => a.name), note: i.note, qty: i.qty, unit: i.price, gstPct: Number(i.gstPct ?? 0), extras: itemExtras(i), status: i.status });

function ItemModal({ item, onAdd, onClose }) {
  const [variant, setVariant] = useState(item.variants[0]?.name || '');
  const [addons, setAddons] = useState([]);
  const [note, setNote] = useState('');
  const [qty, setQty] = useState(1);
  const unit = unitOf(item, variant, addons);
  const qtyTotal = unit * qty;
  const gst = roundMoney(qtyTotal * Number(item.gstPct ?? 0) / 100);
  const toggle = (n) => setAddons((a) => (a.includes(n) ? a.filter((x) => x !== n) : [...a, n]));
  return (
    <Modal title={`${item.icon} ${item.name}`} subtitle={`Base price ${inr(item.price)}`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn" onClick={() => onAdd({ item, variant, addons, note, qty })}>Add to order · {inr(qtyTotal + gst)}</button></>}>
      {item.variants.length > 0 && <div className="field"><label>Size / variant</label>
        <div className="opts">{item.variants.map((v) => (
          <button key={v.name} type="button" className={`opt ${variant === v.name ? 'on' : ''}`} onClick={() => setVariant(v.name)}>{v.name}{v.price ? ` +${inr(v.price)}` : ''}</button>))}</div></div>}
      {item.addons.length > 0 && <div className="field"><label>Add-ons</label>
        <div className="opts">{item.addons.map((a) => (
          <button key={a.name} type="button" className={`opt ${addons.includes(a.name) ? 'on' : ''}`} onClick={() => toggle(a.name)}>{a.name}{a.price ? ` +${inr(a.price)}` : ''}</button>))}</div></div>}
      <div className="field"><label>Special instructions</label>
        <textarea maxLength={200} value={note} placeholder="e.g. Less spicy, no onion" onChange={(e) => setNote(e.target.value)} />
        <div className="muted" style={{ textAlign: 'right' }}>{note.length}/200</div></div>
      <div className="field"><label>Quantity</label>
        <div className="qty"><button onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button><b>{qty}</b><button onClick={() => setQty((q) => Math.min(20, q + 1))}>+</button></div></div>
      <div className="kv"><span>Item subtotal</span><b>{inr(qtyTotal)}</b></div>
      <div className="kv"><span>GST ({Number(item.gstPct ?? 0)}%)</span><b>{inr(gst)}</b></div>
      <div className="kv total"><span>Total including GST</span><b>{inr(qtyTotal + gst)}</b></div>
    </Modal>
  );
}

export default function NewOrder() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const orderId = Number(params.get('order')) || 0;
  const { orders } = useOrders();
  const { menu, loading } = useMenu({ all: true });
  const { tables } = useTables(8000);

  const [type, setType] = useState('dine_in');
  const [table, setTable] = useState(params.get('table') || '');
  const [guests, setGuests] = useState(2);
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [cart, setCart] = useState([]);          // new lines
  const [existing, setExisting] = useState([]);  // rows already in a running order (read only)
  const [editing, setEditing] = useState(null);  // the draft / running order being changed
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [noteFor, setNoteFor] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);

  // open an existing draft (editable) or running order (add items)
  useEffect(() => {
    if (!orderId || loaded.current) return;
    const o = orders.find((x) => x.id === orderId);
    if (!o) return;
    loaded.current = true;
    setEditing(o); setType(o.orderType); setTable(o.table ? String(o.table) : ''); setGuests(o.guests);
    setCustomer(o.customerName); setNotes(o.notes);
    if (o.status === 'draft') setCart(o.items.map((i) => ({ ...fromRow(i), key: sigOf(fromRow(i)) })));
    else setExisting(o.items.map(fromRow));
  }, [orders, orderId]);

  const isDraft = editing?.status === 'draft';
  const adding = Boolean(editing) && !isDraft;
  const cats = ['All', ...new Set(menu.map((m) => m.cat))];
  const shown = menu.filter((m) => (cat === 'All' || m.cat === cat) && m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const selectedTable = tables.find((t) => String(t.number) === table) || null;
  const maxGuests = selectedTable ? Number(selectedTable.seats) + 1 : 1;
  const freeTables = tables.filter((t) => (!t.order && ['available', 'reserved'].includes(t.status)) || String(t.number) === table);
  const highlight = (value) => { const term=q.trim(); if(!term) return value; const at=value.toLowerCase().indexOf(term.toLowerCase()); return at<0?value:<>{value.slice(0,at)}<mark>{value.slice(at,at+term.length)}</mark>{value.slice(at+term.length)}</>; };
  const total = cart.reduce((s, l) => s + lineSubtotal(l), 0);
  const gstTotal = orderGst({ items: cart });
  const grandTotal = orderTotalWithGst({ items: cart });
  const gstLabel = gstRateLabel({ items: cart });
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const inCart = useMemo(() => cart.reduce((a, l) => ({ ...a, [l.id]: (a[l.id] || 0) + l.qty }), {}), [cart]);

  const addLine = ({ item, variant = '', addons = [], note = '', qty = 1 }) => {
    const line = { id: item.id, name: item.name, variant, addons, note: note.trim(), qty, unit: unitOf(item, variant, addons), gstPct: Number(item.gstPct ?? 0), extras: [variant, ...addons].filter(Boolean).join(' · ') };
    line.key = sigOf(line);
    setCart((c) => {
      const at = c.findIndex((l) => l.key === line.key);
      if (at < 0) return [...c, line];
      return c.map((l, i) => (i === at ? { ...l, qty: Math.min(20, l.qty + qty) } : l));
    });
    setPicked(null); setErr('');
  };
  const step = (key, d) => setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: Math.min(20, l.qty + d) } : l)).filter((l) => l.qty > 0));
  const setNote = (key, note) => setCart((c) => c.map((l) => { if (l.key !== key) return l; const n = { ...l, note }; return n; }));
  const tap = (m) => {
    if (!m.available) return;
    if (m.variants.length || m.addons.length) setPicked(m); else addLine({ item: m });
  };

  const submit = async (send) => {
    setErr('');
    if (!adding && !cart.length) return setErr('Add at least one item');
    if (adding && !cart.length) return setErr('Add the new items first');
    if (type === 'dine_in' && !editing && !table) return setErr('Select a table');
    if (type === 'dine_in' && !editing && selectedTable && (!Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > maxGuests)) {
      return setErr(`This table allows up to ${maxGuests} guests (${selectedTable.seats} seats + 1 extra).`);
    }
    setSaving(true);
    let r;
    if (adding || isDraft) {
      // merge with the rows already on the order so nothing is lost
      const merged = new Map(existing.map((l) => [sigOf(l), { ...l }]));
      cart.forEach((l) => {
        const k = sigOf(l);
        if (merged.has(k)) merged.get(k).qty = Math.min(20, merged.get(k).qty + l.qty); else merged.set(k, l);
      });
      r = await api(`orders/${editing.id}/items/`, { method: 'PUT', body: { items: [...merged.values()].map(toPayload) } });
      if (r.ok && isDraft && send) r = await api(`orders/${editing.id}/send/`, { method: 'POST', body: {} });
    } else {
      r = await api('orders/', { method: 'POST', body: {
        orderType: type, table: type === 'dine_in' ? Number(table) : undefined, guests: Number(guests) || 1, customerName: customer,
        phone, address, notes, draft: !send, items: cart.map(toPayload) } });
    }
    setSaving(false);
    if (!r.ok) return setErr(errorMessage(r.data));
    nav('/waiter/orders');
  };

  return (
    <>
      <PageHeader title={adding ? `Add items · ${where(editing)}` : isDraft ? 'Edit draft' : 'Create Order'}
        subtitle={adding ? `Order #${editing.kot}. New items go straight to the kitchen.` : 'Select order type, add items and customise them'} />
      <div className="order-layout">
        <div>
          <input className="menu-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search menu items..." aria-label="Search menu" />
          <div className="tabs">{cats.map((c) => <button key={c} className={`tab ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
          {loading ? <div className="splash">Loading menu...</div> : shown.length === 0 ? <Empty text="No items match" /> : (
            <div className="menu">
              {shown.map((m) => (
                <div key={m.id} className={`menu-item ${m.available ? '' : 'off'}`}>
                  {inCart[m.id] > 0 && <span className="inc">{inCart[m.id]}</span>}
                  <div className="emoji">{m.image ? <img src={imageSrc(m.image)} alt={m.name} style={{width:56,height:48,objectFit:"cover",borderRadius:8}} /> : m.icon}</div><b>{highlight(m.name)}</b><span>{inr(m.price)}<small style={{display:'block',fontSize:11,color:'#777'}}>GST {m.gstPct ?? 0}% · Stock: {m.stock ?? 0}</small></span>
                  {m.available && Number(m.stock ?? 0) > 0
                    ? <button className="addbtn" onClick={() => tap(m)} aria-label={`Add ${m.name}`}>{m.variants.length || m.addons.length ? 'Customise +' : 'Add +'}</button>
                    : <small className="unav">{Number(m.stock ?? 0) <= 0 ? 'Sold out · 0 left' : `Unavailable${m.reason ? ` · ${m.reason}` : ''}`}</small>}
                </div>))}
            </div>)}
        </div>

        <Card title="Order summary" className="cart">
          {!editing && <div className="seg">{TYPES.map(([k, l]) => <button key={k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{l}</button>)}</div>}
          {!editing && type === 'dine_in' && <div className="two">
            <div className="field"><label>Table</label>
              <select value={table} onChange={(e) => {
                const nextTable = e.target.value;
                const next = tables.find((t) => String(t.number) === nextTable);
                setTable(nextTable);
                setGuests((current) => Math.min(Number(current) || 1, next ? Number(next.seats) + 1 : 1));
                setErr('');
              }}>
                <option value="">Select</option>{freeTables.map((t) => <option key={t.number} value={t.number}>T{t.number} ({t.seats} seats)</option>)}</select></div>
            <div className="field"><label>Guests</label>
              <input type="number" min="1" max={maxGuests} value={guests} disabled={!selectedTable} onChange={(e) => {
                if (e.target.value === '') {
                  setGuests('');
                  return;
                }
                const value = Number(e.target.value);
                if (e.target.value !== '' && Number.isFinite(value)) {
                  setGuests(Math.min(Math.max(1, value), maxGuests));
                }
              }} />
              <small className="muted">{selectedTable ? `${selectedTable.seats} seats + 1 extra · Maximum ${maxGuests}` : 'Select a table to set the guest limit.'}</small>
            </div></div>}
          {!editing && <div className="field"><label>Customer (optional)</label><input maxLength={80} value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Name" /></div>}
          {!editing && type === 'delivery' && <>
            <div className="field"><label>Phone</label><input maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." /></div>
            <div className="field"><label>Delivery address</label><input maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} /></div></>}

          {adding && existing.length > 0 && <div className="exist"><div className="muted">Already ordered</div>
            {existing.map((l, i) => <div key={i} className="kv"><span>{l.qty} × {l.name}{l.extras && <small> {l.extras}</small>}</span><span className={`ist ${l.status}`}>{l.status}</span></div>)}</div>}

          <div className="lines">
            {cart.length === 0 ? <Empty text={adding ? 'No new items yet' : 'Cart is empty'} /> : cart.map((l) => (
              <div key={l.key} className="line">
                <div className="lt"><b>{l.name}</b>{l.extras && <small>{l.extras}</small>}
                  <small>GST {l.gstPct ?? 0}% · {inr(lineGst(l))}</small>
                  {noteFor === l.key
                    ? <input autoFocus maxLength={200} className="ninput" value={l.note} placeholder="Note for the kitchen" onChange={(e) => setNote(l.key, e.target.value)} onBlur={() => setNoteFor('')} />
                    : <button className="notebtn" onClick={() => setNoteFor(l.key)}>{l.note ? `📝 ${l.note}` : '+ Add note'}</button>}</div>
                <div className="qty sm"><button onClick={() => step(l.key, -1)}>−</button><b>{l.qty}</b><button onClick={() => step(l.key, 1)}>+</button></div>
                <b className="lp">{inr(lineTotal(l))}</b>
              </div>))}
          </div>

          <div className="field"><label>Additional notes for kitchen (optional)</label>
            <textarea maxLength={200} value={notes} disabled={Boolean(editing)} placeholder="e.g. Serve iced latte first" onChange={(e) => setNotes(e.target.value)} />
            {!editing && <div className="muted" style={{ textAlign: 'right' }}>{notes.length}/200</div>}</div>

          <div className="kv"><span>Items subtotal ({count})</span><b>{inr(total)}</b></div>
          <div className="kv"><span>GST ({gstLabel})</span><b>{inr(gstTotal)}</b></div>
          <div className="kv total"><span>Total including GST</span><b>{inr(grandTotal)}</b></div>
          <p className="muted">Service charge is added on the final bill.</p>
          {err && <div className="alert" role="alert">{err}</div>}
          <div className="row" style={{ marginTop: 12 }}>
            {!adding && <button className="btn ghost" disabled={saving} onClick={() => submit(false)}>Save draft</button>}
            <button className="btn" style={{ flex: 1 }} disabled={saving} onClick={() => submit(true)}>{saving ? 'Sending...' : adding ? 'Send new items' : 'Send to Kitchen'}</button>
          </div>
        </Card>
      </div>
      {picked && <ItemModal item={picked} onAdd={addLine} onClose={() => setPicked(null)} />}
    </>
  );
}
