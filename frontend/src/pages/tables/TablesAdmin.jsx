// src/pages/tables/TablesAdmin.jsx
import { useMemo, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { Field } from '../../components/forms.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import './TablesAdmin.css';

/* Owner / manager: set up the dining room. The waiter floor shows exactly the tables created here. */
export default function TablesAdmin() {
  const { data, loading, reload } = useApi('tables/', { poll: 15000 });
  const [form, setForm] = useState(null);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [view, setView] = useState('floor');
  const [sel, setSel] = useState(null);
  const [floor, setFloor] = useState('all');
  const tables = data || [];
  const floors = useMemo(() => [...new Set(tables.map((t) => t.floor))], [tables]);
  const seats = tables.reduce((s, t) => s + t.seats, 0);
  const visible = floor === 'all' ? tables : tables.filter((t) => t.floor === floor);
  const selected = tables.find((t) => t.number === sel) || visible[0] || null;

  const statusClass = (t) => t.order ? 'red'
    : t.status === 'available' ? 'green'
      : t.status === 'billing' ? 'amber'
        : t.status === 'reserved' ? 'indigo'
          : t.status === 'occupied' ? 'red' : 'gray';

  const open = (t) => { setErrs({}); setForm(t ? { edit: true, number: t.number, seats: t.seats, floor: t.floor } : { number: Math.max(0, ...tables.map((x) => x.number)) + 1, seats: 4, floor: floors[0] || 'Ground Floor' }); };
  const save = async (e) => {
    e.preventDefault();
    const seatCount = Number(form.seats);
    if (!Number.isInteger(seatCount) || seatCount < 1 || seatCount > 8) {
      setErrs({ seats: 'Seats must be between 1 and 8' });
      return;
    }
    setErrs({});
    setBusy(true);
    const r = form.edit ? await api(`tables/${form.number}/`, { method: 'PATCH', body: { seats: form.seats, floor: form.floor } })
      : await api('tables/', { method: 'POST', body: { number: form.number, seats: form.seats, floor: form.floor } });
    setBusy(false);
    if (!r.ok) return setErrs({ ...fieldErrors(r.data), _: r.data.detail });
    setNotice(form.edit ? `Table ${form.number} updated` : `Table ${form.number} added`); setForm(null); reload();
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete table ${t.number}?`)) return;
    const r = await api(`tables/${t.number}/`, { method: 'DELETE' });
    setNotice(r.ok ? `Table ${t.number} deleted` : errorMessage(r.data)); reload();
  };

  return (
    <div className="tb-page">

      <header className="tb-hero">
        <span className="tb-hero-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="4" width="14" height="17" rx="2.5" />
            <path d="M9 4.5V3h6v1.5" />
            <path d="M9 10h6M9 14h4" />
          </svg>
        </span>
        <div className="tb-hero-txt">
          <h1>Tables</h1>
          <p>Set up your dining room. Waiters see these tables on their floor.</p>
        </div>
        <button className="tb-btn" onClick={() => open(null)}>+ Add table</button>
      </header>

      {notice && <div className="tb-alert ok" role="status">{notice}</div>}

      {loading ? (
        <div className="tb-card"><p className="tb-empty">Loading tables...</p></div>
      ) : tables.length === 0 ? (
        <div className="tb-card"><p className="tb-empty">No tables yet. Click “Add table” to create the first one.</p></div>
      ) : (
        <>
          <div className="tb-sub">
            <div className="tb-viewtabs" role="tablist">
              <button
                role="tab"
                aria-selected={view === 'floor'}
                className={`tb-vtab${view === 'floor' ? ' on' : ''}`}
                onClick={() => setView('floor')}
              >
                Floor view
              </button>
              <button
                role="tab"
                aria-selected={view === 'list'}
                className={`tb-vtab${view === 'list' ? ' on' : ''}`}
                onClick={() => setView('list')}
              >
                Table list
              </button>
            </div>
            <select className="tb-select" value={floor} onChange={(e) => setFloor(e.target.value)} aria-label="Floor">
              <option value="all">All floors</option>
              {floors.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>

          <div className="tb-legend">
            <span className="tb-lg"><i className="tb-dot green" />Available</span>
            <span className="tb-lg"><i className="tb-dot red" />Occupied</span>
            <span className="tb-lg"><i className="tb-dot amber" />Billing</span>
            <span className="tb-lg"><i className="tb-dot indigo" />Reserved</span>
            <span className="tb-lg"><i className="tb-dot gray" />Out of service</span>
          </div>

          {view === 'floor' ? (
            <div className="tb-board">
              <section className="tb-plan">
                {visible.length === 0 ? (
                  <p className="tb-empty">No tables on this floor</p>
                ) : (
                  <div className="tb-plan-grid">
                    {visible.map((t, idx) => (
                      <button
                        key={t.number}
                        type="button"
                        className={`tb-tile ${statusClass(t)}${idx % 5 === 1 ? ' round' : ''}${selected && selected.number === t.number ? ' sel' : ''}`}
                        onClick={() => setSel(t.number)}
                        aria-pressed={selected ? selected.number === t.number : false}
                      >
                        <span className="tb-tile-num">T{t.number}</span>
                        <span className="tb-tile-seats">{t.seats} seats</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <aside className="tb-detail">
                <h2>Table details</h2>
                {selected ? (
                  <>
                    <div className="tb-dhead">
                      <b>T{selected.number}</b>
                      <span className={`tb-badge ${statusClass(selected)}`}>{selected.status.replace('_', ' ')}</span>
                    </div>
                    <div className="tb-rows">
                      <div className="tb-row"><span>Floor</span><b>{selected.floor}</b></div>
                      <div className="tb-row"><span>Capacity</span><b>{selected.seats}</b></div>
                      <div className="tb-row"><span>Status</span><b className="cap">{selected.status.replace('_', ' ')}</b></div>
                    </div>
                    {selected.order && (
                      <div className="tb-order">
                        <h3>Current order</h3>
                        <p>
                          {typeof selected.order === 'object' && (selected.order.code || selected.order.id)
                            ? (selected.order.code || `Order ${selected.order.id}`)
                            : 'Order in progress'}
                        </p>
                      </div>
                    )}
                    <div className="tb-panel-acts">
                      <button className="tb-btn full" onClick={() => open(selected)}>Edit table</button>
                      <button
                        className="tb-btn-ghost"
                        disabled={!!selected.order}
                        title={selected.order ? 'Has a running order' : ''}
                        onClick={() => remove(selected)}
                      >
                        Delete table
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="tb-empty">No table selected</p>
                )}
              </aside>
            </div>
          ) : (
            <div className="tb-card">
              {visible.length === 0 ? (
                <p className="tb-empty">No tables on this floor</p>
              ) : (
                <div className="tb-table-wrap">
                  <table className="tb-table">
                    <thead>
                      <tr>
                        {['Table', 'Floor', 'Seats', 'Status', ''].map((h, idx) => <th key={idx}>{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((t) => (
                        <tr key={t.number}>
                          <td><span className="tb-tnum">T{t.number}</span></td>
                          <td>{t.floor}</td>
                          <td>{t.seats}</td>
                          <td>
                            <span className={`tb-badge ${statusClass(t)}`}>{t.status.replace('_', ' ')}</span>
                          </td>
                          <td>
                            <div className="tb-acts">
                              <button className="tb-act" onClick={() => open(t)}>Edit</button>
                              <button
                                className="tb-act del"
                                disabled={!!t.order}
                                title={t.order ? 'Has a running order' : ''}
                                onClick={() => remove(t)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {form && (
        <Modal title={form.edit ? `Edit table ${form.number}` : 'Add table'} className="tb-modal" onClose={() => setForm(null)}
          footer={<><button type="button" className="btn ghost" onClick={() => setForm(null)}>Cancel</button><button form="tbl-form" className="btn" disabled={busy}>{busy ? 'Saving...' : 'Save'}</button></>}>
          <form id="tbl-form" onSubmit={save} noValidate>
            <Field label="Table number" error={errs.number}><input type="number" min="1" max="500" value={form.number} disabled={form.edit} onChange={(e) => setForm({ ...form, number: e.target.value })} /></Field>
            <Field label="Seats" error={errs.seats}><input type="number" min="1" max="8" value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} /></Field>
            <Field label="Floor / area" error={errs.floor}><input list="floors" value={form.floor} maxLength={40} onChange={(e) => setForm({ ...form, floor: e.target.value })} /><datalist id="floors">{floors.map((x) => <option key={x} value={x} />)}</datalist></Field>
            {errs._ && <div className="alert">{errs._}</div>}
          </form>
        </Modal>)}
    </div>
  );
}