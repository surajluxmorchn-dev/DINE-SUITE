import { useEffect, useState } from 'react';
import { Field } from '../../components/forms.jsx';
import { Card, Empty, PageHeader } from '../../components/ui.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api, fieldErrors } from '../../services/api.js';

/* Owner-only: receipt details, the restaurant GST reference and the service charge. */
export default function RestaurantSettings() {
  const { data, reload } = useApi('settings/');
  const [f, setF] = useState(null);
  const [errs, setErrs] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ ...data }); }, [data]);
  if (!f) return <Empty text="Loading settings..." />;
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setMsg(''); };

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = await api('settings/', { method: 'PATCH', body: { name: f.name, address: f.address, phone: f.phone, gstin: f.gstin, taxPct: f.taxPct, servicePct: f.servicePct } });
    setBusy(false);
    if (!r.ok) return setErrs({ ...fieldErrors(r.data), _: r.data.detail });
    setErrs({}); setMsg('Settings saved. Food GST uses each dish’s saved percentage; service charge uses the new rate on new bills.'); reload();
  };

  return (
    <>
      <PageHeader title="Restaurant Settings" subtitle="Receipt details and service charge. Food GST is calculated from each dish’s saved percentage." />
      <Card>
        <form onSubmit={save} noValidate className="ft-grid" style={{ maxWidth: 760 }}>
          <div className="span2"><Field label="Restaurant name" error={errs.name}><input value={f.name} maxLength={80} onChange={set('name')} /></Field></div>
          <div className="span2"><Field label="Address" error={errs.address}><input value={f.address} maxLength={200} onChange={set('address')} /></Field></div>
          <Field label="Phone" error={errs.phone}><input value={f.phone} maxLength={30} onChange={set('phone')} /></Field>
          <Field label="GSTIN" error={errs.gstin}><input value={f.gstin} maxLength={20} onChange={set('gstin')} /></Field>
          <Field label="Restaurant GST reference (%)" error={errs.taxPct} hint="Reference only — dish GST % is used on bills"><input type="number" min="0" max="40" step="0.01" value={f.taxPct} onChange={set('taxPct')} /></Field>
          <Field label="Service charge (%)" error={errs.servicePct} hint="0 – 40"><input type="number" min="0" max="40" step="0.01" value={f.servicePct} onChange={set('servicePct')} /></Field>
          <div className="span2">
            {errs._ && <div className="alert">{errs._}</div>}
            {msg && <div className="alert ok" role="status">{msg}</div>}
            <button className="btn" disabled={busy}>{busy ? 'Saving...' : 'Save settings'}</button>
          </div>
        </form>
      </Card>
    </>
  );
}
