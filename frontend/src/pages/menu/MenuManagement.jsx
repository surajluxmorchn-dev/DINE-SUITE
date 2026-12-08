// src/pages/menu/MenuManagement.jsx
import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import Modal from '../../components/Modal.jsx';
import { Field, OptionRows } from '../../components/forms.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import { clock, inr } from '../../utils/format.js';
import './MenuManagement.css';

const STATIONS = ['grill', 'main', 'breakfast', 'beverage', 'dessert'];
const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/api\/?$/i, '').replace(/\/+$/, '');
const imageSrc = (src) => src && (src.startsWith('http') ? src : `${API_ORIGIN}${src}`);

const EMPTY = { name: '', category: '', price: '', icon: '', station: 'main', prepMinutes: 10, description: '', image: '', stock: 80, lowStockThreshold: 5, gstPct: 5, variants: [], addons: [] };
const rows = (list) => (list || []).map((o) => ({ name: o.name, price: o.price }));

const EASE = [0.22, 1, 0.36, 1];

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } },
};

const rise = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE } },
};

export default function MenuManagement() {
  const { data, loading, reload } = useApi('menu/admin/');
  const [tab, setTab] = useState('items');
  const changes = useApi(tab === 'changes' ? 'menu/changes/' : null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [form, setForm] = useState(null);       // null = closed, { id?, ...fields }
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState('');

  const items = data || [];
  const cats = useMemo(() => [...new Set(items.map((i) => i.cat))].sort(), [items]);
  const shown = items.filter((i) => (cat === 'All' || i.cat === cat) && `${i.name} ${i.description}`.toLowerCase().includes(q.trim().toLowerCase()));

  const open = (item) => {
    setErrs({});
    setForm(item ? { id: item.id, name: item.name, category: item.cat, price: item.price, icon: item.icon, station: item.station, prepMinutes: item.prepMinutes,
      description: item.description || '', image: '', imagePreview: item.image || '', stock: item.stock ?? 80, lowStockThreshold: item.lowStockThreshold ?? 5, gstPct: item.gstPct ?? 5, variants: rows(item.variants), addons: rows(item.addons) } : { ...EMPTY });
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const highlight = (value) => { const term = q.trim(); if (!term) return value; const at = value.toLowerCase().indexOf(term.toLowerCase()); return at < 0 ? value : <>{value.slice(0, at)}<mark>{value.slice(at, at + term.length)}</mark>{value.slice(at + term.length)}</>; };

  const save = async (e) => {
    e.preventDefault();
    const clean = (list) => list.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), price: Number(r.price) || 0 }));
    const body = new FormData();
    Object.entries({ name: form.name, category: form.category, price: form.price, icon: form.icon, station: form.station, prepMinutes: form.prepMinutes, description: form.description, stock: form.stock, lowStockThreshold: form.lowStockThreshold, gstPct: form.gstPct, variants: JSON.stringify(clean(form.variants)), addons: JSON.stringify(clean(form.addons)) }).forEach(([k,v]) => body.append(k, v));
    if (form.image instanceof File) body.append('image', form.image);
    setBusy(true);
    const r = form.id ? await api(`menu/admin/${form.id}/`, { method: 'PATCH', body }) : await api('menu/admin/', { method: 'POST', body });
    setBusy(false);
    if (!r.ok) return setErrs({ ...fieldErrors(r.data), _: r.data.detail });
    setForm(null); setNotice(form.id ? `${r.data.name} updated` : `${r.data.name} added to the menu`); reload();
  };

  const toggle = async (i) => {
    const reason = i.available ? window.prompt(`Hide ${i.name} from the menu. Reason?`, 'Out of season') : '';
    if (i.available && reason === null) return;
    const r = await api(`menu/admin/${i.id}/`, { method: 'PATCH', body: { available: !i.available, reason } });
    setNotice(r.ok ? '' : errorMessage(r.data)); reload();
  };
  const remove = async (i) => {
    if (!window.confirm(`Delete ${i.name} from the menu? Old bills keep it.`)) return false;
    setDeleting(true);
    const r = await api(`menu/admin/${i.id}/`, { method: 'DELETE' });
    setDeleting(false);
    if (!r.ok) { setNotice(errorMessage(r.data)); return false; }
    setNotice(`${i.name} deleted`);
    reload();
    return true;
  };
  const deleteFromForm = async () => {
    const ok = await remove({ id: form.id, name: form.name });
    if (ok) setForm(null);
  };

  return (
    <motion.div className="mu-page" variants={container} initial="hidden" animate="show">

      <motion.header className="mu-head" variants={rise}>
        <div>
          <h1>Menu & Pricing</h1>
          <p>Add dishes, change prices, sizes and add-ons. Waiters and cashiers see changes straight away.</p>
        </div>
        <button className="mu-btn" onClick={() => open(null)}>+ Add dish</button>
      </motion.header>

      <motion.div className="mu-stats" variants={container}>
        <motion.article className="mu-stat" variants={rise}>
          <span className="mu-k">Dishes</span>
          <b className="mu-v">{items.length}</b>
        </motion.article>

        <motion.article className="mu-stat" variants={rise}>
          <span className="mu-k">Available</span>
          <b className="mu-v">{items.filter((i) => i.available).length}</b>
        </motion.article>

        <motion.article className="mu-stat" variants={rise}>
          <span className="mu-k">Hidden today</span>
          <b className="mu-v">{items.filter((i) => !i.available).length}</b>
        </motion.article>

        <motion.article className="mu-stat" variants={rise}>
          <span className="mu-k">Categories</span>
          <b className="mu-v">{cats.length}</b>
        </motion.article>
      </motion.div>

      {notice && <div className="mu-alert ok" role="status">{notice}</div>}

      <div className="mu-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'items'}
          className={`mu-tab${tab === 'items' ? ' on' : ''}`}
          onClick={() => setTab('items')}
        >
          Dishes
        </button>
        <button
          role="tab"
          aria-selected={tab === 'changes'}
          className={`mu-tab${tab === 'changes' ? ' on' : ''}`}
          onClick={() => setTab('changes')}
        >
          Price & change history
        </button>
      </div>

      {tab === 'items' ? (
        <motion.section className="mu-card" variants={rise}>
          <div className="mu-toolbar">
            <input
              className="mu-search"
              placeholder="Search dishes..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search dishes"
            />
            <div className="mu-chips">
              {['All', ...cats].map((c) => (
                <button
                  key={c}
                  className={`mu-chip${cat === c ? ' on' : ''}`}
                  onClick={() => setCat(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="mu-empty">Loading menu...</p>
          ) : shown.length === 0 ? (
            <p className="mu-empty">No dishes found</p>
          ) : (
            <div className="mu-table-wrap">
              <table className="mu-table">
                <thead>
                  <tr>
                    {['Dish', 'Category', 'Price', 'GST', 'Stock', 'Station', 'Prep', 'Status', ''].map((h, idx) => (
                      <th key={idx}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((i, idx) => (
                    <motion.tr
                      key={i.id}
                      className={i.available ? 'mu-row-available' : ''}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.26, delay: Math.min(idx * 0.025, 0.25), ease: EASE }}
                    >
                      <td>
                        <div className="mu-dish">
                          <span className="mu-dish-ico">
                            {i.image ? <img src={imageSrc(i.image)} alt={i.name} /> : i.icon || '🍽️'}
                          </span>
                          <div>
                            <b>{highlight(i.name)}</b>
                            <small>
                              {i.description || [i.variants.length && `${i.variants.length} sizes`, i.addons.length && `${i.addons.length} add-ons`].filter(Boolean).join(' · ') || '—'}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>{i.cat}</td>
                      <td className="mu-money"><b>{inr(i.price)}</b></td>
                      <td>{i.gstPct ?? 5}%</td>
                      <td><b>{i.stock ?? 0}</b> <small className="mu-muted">available</small></td>
                      <td className="mu-cap">{i.station}</td>
                      <td>{i.prepMinutes} min</td>
                      <td>
                        {i.available
                          ? <span className="mu-badge green">available</span>
                          : <span className="mu-badge red">{i.reason || 'hidden'}</span>}
                      </td>
                      <td>
                        <div className="mu-acts">
                          <button className="mu-act" onClick={() => open(i)}>Edit</button>
                          <button className="mu-act" onClick={() => toggle(i)}>{i.available ? 'Hide' : 'Show'}</button>
                          <button className="mu-act danger" onClick={() => remove(i)} disabled={deleting}>Delete</button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </motion.section>
      ) : (
        <motion.section className="mu-card" variants={rise}>
          {!changes.data ? (
            <p className="mu-empty">Loading...</p>
          ) : changes.data.length === 0 ? (
            <p className="mu-empty">No changes yet</p>
          ) : (
            <div className="mu-table-wrap">
              <table className="mu-table">
                <thead>
                  <tr>
                    {['When', 'Dish', 'Change', 'By'].map((h) => <th key={h}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {changes.data.map((c, idx) => (
                    <motion.tr
                      key={c.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.26, delay: Math.min(idx * 0.025, 0.25), ease: EASE }}
                    >
                      <td>{clock(c.at)}</td>
                      <td><b>{c.item}</b></td>
                      <td>
                        {c.field === 'created'
                          ? `Added at ${inr(c.new)}`
                          : c.field === 'price'
                            ? `Price ${inr(c.old)} → ${inr(c.new)}`
                            : `${c.field}: ${c.old} → ${c.new}`}
                      </td>
                      <td>{c.by}</td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </motion.section>
      )}

      {form && (
        <Modal wide className="mu-dish-modal" title={form.id ? 'Edit dish' : 'Add dish'} subtitle="Prices are in rupees. Sizes and add-ons add to the base price." onClose={() => setForm(null)}
          footer={
            <div className="mu-foot">
              {form.id && (
                <button type="button" className="mu-del" onClick={deleteFromForm} disabled={deleting}>
                  {deleting ? 'Deleting...' : 'Delete dish'}
                </button>
              )}
              <button type="button" className="btn ghost" onClick={() => setForm(null)}>Cancel</button>
              <button form="dish-form" className="btn" disabled={busy}>{busy ? 'Saving...' : 'Save dish'}</button>
            </div>
          }>
          <form id="dish-form" onSubmit={save} noValidate>
            <div className="ft-grid">
              <Field label="Dish name" error={errs.name}><input value={form.name} maxLength={100} onChange={set('name')} autoFocus /></Field>
              <Field label="Category" error={errs.category}>
                <input list="cats" value={form.category} maxLength={40} onChange={set('category')} placeholder="Starters, Mains..." /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
              <Field label="Price (₹)" error={errs.price}><input type="number" min="0" step="0.01" value={form.price} onChange={set('price')} /></Field>
              <Field label="Emoji icon" error={errs.icon}><input value={form.icon} maxLength={8} onChange={set('icon')} placeholder="🍛" /></Field>
              <Field label="Kitchen station" error={errs.station}><select value={form.station} onChange={set('station')}>{STATIONS.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Prep time (minutes)" error={errs.prepMinutes}><input type="number" min="1" max="180" value={form.prepMinutes} onChange={set('prepMinutes')} /></Field>
              <div className="span2"><Field label="Short description" error={errs.description}><input value={form.description} maxLength={200} onChange={set('description')} /></Field></div>
              <div className="span2"><Field label="Food photo" error={errs.image} hint="Choose an image from your device; no URL needed"><input type="file" accept="image/*" onChange={e => setForm({ ...form, image: e.target.files?.[0] || null })} /></Field>{form.imagePreview && <img src={imageSrc(form.imagePreview)} alt="Dish preview" style={{width:110,height:80,objectFit:'cover',borderRadius:8}} />}</div>
              <Field label="Available stock quantity"><input type="number" min="0" value={form.stock} onChange={set('stock')} /></Field>
              <Field label="Low stock alert at"><input type="number" min="0" value={form.lowStockThreshold} onChange={set('lowStockThreshold')} /></Field>
              <Field label="Food GST (%)"><input type="number" min="0" max="40" step="0.01" value={form.gstPct} onChange={set('gstPct')} /></Field>
              <div className="span2"><Field label="Sizes (e.g. Large + ₹30)" error={errs.variants}><OptionRows rows={form.variants} onChange={(v) => setForm({ ...form, variants: v })} addLabel="Add size" /></Field></div>
              <div className="span2"><Field label="Add-ons (e.g. Extra cheese + ₹40)" error={errs.addons}><OptionRows rows={form.addons} onChange={(v) => setForm({ ...form, addons: v })} addLabel="Add add-on" /></Field></div>
            </div>
            {errs._ && <div className="alert">{errs._}</div>}
          </form>
        </Modal>)}
    </motion.div>
  );
}