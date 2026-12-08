import { useState } from 'react';
import { Boxes, PackageX, Plus, TriangleAlert, WalletCards } from 'lucide-react';
import Modal from '../../components/Modal.jsx';
import { Chips, Field, Tabs } from '../../components/forms.jsx';
import { Badge, Card, Empty, PageHeader, StatCard, Table } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import { clock, inr, num } from '../../utils/format.js';
import './Inventory.css';

const KINDS = { in: ['Stock in', 'Add stock that arrived'], out: ['Use stock', 'Stock used in the kitchen'], waste: ['Waste', 'Spoiled, dropped or expired'], adjust: ['Count', 'Set the counted total'] };
const NEW_ITEM = { name: '', category: 'General', unit: 'kg', quantity: '', minimum: '', cost: '', supplierId: '' };

export default function Inventory() {
  const { user } = useAuth();
  const admin = user.role === 'manager' || user.role === 'owner';
  const items = useApi('inventory/items/', { poll: 15000 });
  const [tab, setTab] = useState('items');
  const history = useApi(tab === 'history' ? 'inventory/movements/' : null);
  const suppliers = useApi(admin ? 'inventory/suppliers/' : null);
  const [q, setQ] = useState('');
  const [view, setView] = useState('All');
  const [move, setMove] = useState(null);      // { item, kind }
  const [mf, setMf] = useState({});
  const [edit, setEdit] = useState(null);      // item form
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [sup, setSup] = useState({ name: '', phone: '' });

  const list = items.data || [];
  const low = list.filter((i) => i.low && !i.out), out = list.filter((i) => i.out);
  const shown = list.filter((i) => `${i.name} ${i.category}`.toLowerCase().includes(q.trim().toLowerCase())
    && (view === 'All' || (view === 'Low' && i.low && !i.out) || (view === 'Out' && i.out)));

  const openMove = (item, kind) => { setErrs({}); setMf({ quantity: '', note: '', cost: item.cost || '', supplierId: item.supplierId || '' }); setMove({ item, kind }); };
  const doMove = async (e) => {
    e.preventDefault(); setBusy(true);
    const r = await api(`inventory/items/${move.item.id}/move/`, { method: 'POST', body: { kind: move.kind, ...mf } });
    setBusy(false);
    if (!r.ok) return setErrs({ ...fieldErrors(r.data), _: r.data.detail });
    setMove(null); setNotice(`${move.item.name}: ${num(r.data.quantity)} ${r.data.unit} in stock`); items.reload();
  };

  const openEdit = (item) => { setErrs({}); setEdit(item ? { ...item, supplierId: item.supplierId || '' } : { ...NEW_ITEM }); };
  const saveItem = async (e) => {
    e.preventDefault(); setBusy(true);
    const body = { name: edit.name, category: edit.category, unit: edit.unit, minimum: edit.minimum || 0, cost: edit.cost || 0, supplierId: edit.supplierId || null };
    const r = edit.id ? await api(`inventory/items/${edit.id}/`, { method: 'PATCH', body })
      : await api('inventory/items/', { method: 'POST', body: { ...body, quantity: edit.quantity || 0 } });
    setBusy(false);
    if (!r.ok) return setErrs({ ...fieldErrors(r.data), _: r.data.detail });
    setEdit(null); setNotice(`${r.data.name} saved`); items.reload(); suppliers.reload();
  };
  const retire = async (i) => {
    if (!window.confirm(`Stop tracking ${i.name}? Its history is kept.`)) return;
    await api(`inventory/items/${i.id}/`, { method: 'PATCH', body: { active: false } }); items.reload();
  };

  const addSupplier = async (e) => {
    e.preventDefault();
    const r = await api('inventory/suppliers/', { method: 'POST', body: sup });
    if (!r.ok) return setNotice(errorMessage(r.data));
    setSup({ name: '', phone: '' }); setNotice(`Supplier ${r.data.name} added`); suppliers.reload();
  };
  const dropSupplier = async (s) => { if (window.confirm(`Remove ${s.name}?`)) { await api(`inventory/suppliers/${s.id}/`, { method: 'DELETE' }); suppliers.reload(); items.reload(); } };

  const tabs = [['items', 'Stock'], ...(admin ? [['history', 'History'], ['suppliers', 'Suppliers']] : [])];
  const setE = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });

  return (
    <div className="inventory-page">
      <PageHeader title="Inventory" subtitle={admin ? 'Track stock, receive deliveries and get low-stock alerts.' : 'Log what you use or waste. Managers get low-stock alerts.'}>
        {admin && <button className="btn" onClick={() => openEdit(null)}><Plus size={16} />Add stock item</button>}
      </PageHeader>

      <div className="stats">
        <StatCard icon={<Boxes size={22} />} label="Items tracked" value={list.length} />
        <StatCard icon={<TriangleAlert size={22} />} label="Low stock" value={low.length} hint={low.length ? 'Reorder soon' : ''} />
        <StatCard icon={<PackageX size={22} />} label="Out of stock" value={out.length} />
        {admin && <StatCard icon={<WalletCards size={22} />} label="Stock value" value={inr(list.reduce((s, i) => s + i.value, 0))} />}
      </div>
      {notice && <div className="alert ok" role="status" style={{ marginBottom: 14 }}>{notice}</div>}
      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'items' && (
        <Card>
          <div className="ft-toolbar">
            <input className="grow" placeholder="Search stock..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search stock" />
            <Chips value={view} onChange={setView} options={['All', 'Low', 'Out']} />
          </div>
          {items.loading ? <Empty text="Loading stock..." /> : shown.length === 0 ? <Empty text="Nothing here" /> : (
            <Table head={['Item', 'In stock', 'Level', 'Minimum', admin && 'Supplier', '']}>
              {shown.map((i) => (
                <tr key={i.id}>
                  <td><b>{i.name}</b><div className="muted">{i.category}</div></td>
                  <td><b>{num(i.quantity)}</b> {i.unit} {i.out ? <Badge tone="red">out</Badge> : i.low ? <Badge tone="amber">low</Badge> : null}</td>
                  <td><div className={`ft-bar ${i.out ? 'out' : i.low ? 'low' : ''}`}><i style={{ width: `${Math.min(100, (i.quantity / Math.max(i.minimum * 3, i.quantity, 1)) * 100)}%` }} /></div></td>
                  <td>{num(i.minimum)} {i.unit}</td>
                  {admin && <td>{i.supplier || '–'}</td>}
                  <td><div className="ft-acts">
                    {admin && <button className="btn sm" onClick={() => openMove(i, 'in')}>+ Stock in</button>}
                    <button className="btn sm ghost" onClick={() => openMove(i, 'out')}>Use</button>
                    <button className="btn sm ghost" onClick={() => openMove(i, 'waste')}>Waste</button>
                    {admin && <button className="btn sm ghost" onClick={() => openMove(i, 'adjust')}>Count</button>}
                    {admin && <button className="btn sm ghost" onClick={() => openEdit(i)}>Edit</button>}
                    {admin && <button className="btn sm ghost" onClick={() => retire(i)}>Remove</button>}</div></td>
                </tr>))}
            </Table>)}
        </Card>)}

      {tab === 'history' && (
        <Card>
          {!history.data ? <Empty text="Loading..." /> : history.data.length === 0 ? <Empty text="No stock movements yet" /> : (
            <Table head={['When', 'Item', 'Type', 'Quantity', 'Balance', 'By', 'Note']}>
              {history.data.map((m) => (
                <tr key={m.id}><td>{clock(m.at)}</td><td><b>{m.item}</b></td><td><Badge tone={m.kind === 'in' ? 'green' : m.kind === 'waste' ? 'red' : 'blue'}>{m.kind}</Badge></td>
                  <td>{m.quantity > 0 ? '+' : ''}{num(m.quantity)} {m.unit}</td><td>{num(m.balance)} {m.unit}</td><td>{m.by}</td><td>{m.note || m.supplier}</td></tr>))}
            </Table>)}
        </Card>)}

      {tab === 'suppliers' && (
        <div className="ft-two">
          <Card title="Suppliers">
            {!suppliers.data || suppliers.data.length === 0 ? <Empty text="No suppliers yet" /> : (
              <Table head={['Name', 'Phone', 'Items', '']}>
                {suppliers.data.map((s) => <tr key={s.id}><td><b>{s.name}</b></td><td>{s.phone || '–'}</td><td>{s.items}</td>
                  <td><button className="btn sm ghost" onClick={() => dropSupplier(s)}>Remove</button></td></tr>)}
              </Table>)}
          </Card>
          <Card title="Add supplier">
            <form onSubmit={addSupplier}>
              <Field label="Name"><input value={sup.name} maxLength={80} onChange={(e) => setSup({ ...sup, name: e.target.value })} /></Field>
              <Field label="Phone"><input value={sup.phone} maxLength={20} onChange={(e) => setSup({ ...sup, phone: e.target.value })} /></Field>
              <button className="btn full">Add supplier</button>
            </form>
          </Card>
        </div>)}

      {move && (
        <Modal title={`${KINDS[move.kind][0]}: ${move.item.name}`} subtitle={`${KINDS[move.kind][1]}. Now ${num(move.item.quantity)} ${move.item.unit}.`} onClose={() => setMove(null)}
          footer={<><button type="button" className="btn ghost" onClick={() => setMove(null)}>Cancel</button><button form="move-form" className="btn" disabled={busy}>{busy ? 'Saving...' : 'Save'}</button></>}>
          <form id="move-form" onSubmit={doMove} noValidate>
            <Field label={move.kind === 'adjust' ? `Counted total (${move.item.unit})` : `Quantity (${move.item.unit})`} error={errs.quantity}>
              <input type="number" min="0" step="0.001" value={mf.quantity} onChange={(e) => setMf({ ...mf, quantity: e.target.value })} autoFocus /></Field>
            {move.kind === 'in' && <div className="ft-grid">
              <Field label="Cost per unit (₹)" error={errs.cost}><input type="number" min="0" step="0.01" value={mf.cost} onChange={(e) => setMf({ ...mf, cost: e.target.value })} /></Field>
              <Field label="Supplier" error={errs.supplierId}><select value={mf.supplierId} onChange={(e) => setMf({ ...mf, supplierId: e.target.value })}>
                <option value="">—</option>{(suppliers.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field></div>}
            <Field label={move.kind === 'waste' || move.kind === 'adjust' ? 'Reason (required)' : 'Note (optional)'} error={errs.note}>
              <input value={mf.note} maxLength={200} onChange={(e) => setMf({ ...mf, note: e.target.value })} /></Field>
            {errs._ && <div className="alert">{errs._}</div>}
          </form>
        </Modal>)}

      {edit && (
        <Modal title={edit.id ? `Edit ${edit.name}` : 'Add stock item'} onClose={() => setEdit(null)}
          footer={<><button type="button" className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><button form="item-form" className="btn" disabled={busy}>{busy ? 'Saving...' : 'Save'}</button></>}>
          <form id="item-form" onSubmit={saveItem} noValidate>
            <div className="ft-grid">
              <div className="span2"><Field label="Name" error={errs.name}><input value={edit.name} maxLength={80} onChange={setE('name')} autoFocus /></Field></div>
              <Field label="Category" error={errs.category}><input value={edit.category} maxLength={40} onChange={setE('category')} /></Field>
              <Field label="Unit" error={errs.unit}><input value={edit.unit} maxLength={10} onChange={setE('unit')} placeholder="kg, L, pcs" /></Field>
              {!edit.id && <Field label="Opening stock" error={errs.quantity}><input type="number" min="0" step="0.001" value={edit.quantity} onChange={setE('quantity')} /></Field>}
              <Field label="Alert when at or below" error={errs.minimum}><input type="number" min="0" step="0.001" value={edit.minimum} onChange={setE('minimum')} /></Field>
              <Field label="Cost per unit (₹)" error={errs.cost}><input type="number" min="0" step="0.01" value={edit.cost} onChange={setE('cost')} /></Field>
              <Field label="Supplier" error={errs.supplierId}><select value={edit.supplierId} onChange={setE('supplierId')}>
                <option value="">—</option>{(suppliers.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            </div>
            {errs._ && <div className="alert">{errs._}</div>}
          </form>
        </Modal>)}
    </div>
  );
}
