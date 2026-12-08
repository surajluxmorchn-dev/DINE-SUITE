/* Small form pieces shared by the admin pages (menu, inventory, staff) */

export function Field({ label, error, hint, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && !error && <small className="muted">{hint}</small>}
      <div className="err">{error}</div>
    </div>
  );
}

/* Row of filter chips: options = ['All', 'Low'] or [[value, label]] */
export function Chips({ value, onChange, options }) {
  return (
    <div className="ft-chips">
      {options.map((o) => {
        const [v, label] = Array.isArray(o) ? o : [o, o];
        return <button key={v} type="button" className={`ft-chip ${value === v ? 'on' : ''}`} onClick={() => onChange(v)}>{label}</button>;
      })}
    </div>
  );
}

/* Tab bar for pages with sections */
export function Tabs({ value, onChange, tabs }) {
  return (
    <div className="ft-tabs" role="tablist">
      {tabs.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} className={`ft-tab ${value === v ? 'on' : ''}`} onClick={() => onChange(v)}>{label}</button>))}
    </div>
  );
}

/* Editable list of { name, price } rows (sizes, add-ons) */
export function OptionRows({ rows, onChange, addLabel, error }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} className="ft-optrow">
          <input placeholder="Name" maxLength={40} value={r.name} onChange={(e) => set(i, 'name', e.target.value)} aria-label="Option name" />
          <input placeholder="+ ₹" type="number" min="0" step="0.01" value={r.price} onChange={(e) => set(i, 'price', e.target.value)} aria-label="Extra price" />
          <button type="button" className="ft-x" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove option">×</button>
        </div>))}
      {rows.length < 10 && <button type="button" className="btn ghost sm" onClick={() => onChange([...rows, { name: '', price: '' }])}>+ {addLabel}</button>}
      <div className="err">{error}</div>
    </div>
  );
}
