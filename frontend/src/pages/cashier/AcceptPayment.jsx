// frontend/src/pages/cashier/AcceptPayment.jsx
import './cashier.css';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { api, errorMessage } from '../../services/api.js';
import { dateTime, gstRateLabel, inr, lineGst, lineSubtotal, longDate, orderGstRates } from '../../utils/format.js';
import { useApi } from '../../hooks/useApi.js';

const n = (v) => Number(v) || 0;
const r2 = (x) => Math.round(x * 100) / 100;
const METHODS = [
  ['cash', 'Cash', 'Received from guest'],
  ['upi', 'UPI', 'UPI payment received'],
  ['card', 'Card', 'Card payment received'],
  ['zomato', 'Zomato', 'Zomato third-party order'],
  ['swiggy', 'Swiggy', 'Swiggy third-party order'],
];

function BillSteps({ step, setStep, canPay }) {
  return (
    <div className="cx-steps" aria-label="Bill steps">
      <button
        type="button"
        className={`cx-step-btn ${step === 'receipt' ? 'on' : ''}`}
        aria-current={step === 'receipt' ? 'step' : undefined}
        onClick={() => setStep('receipt')}
      >
        <i>1</i> Bill &amp; receipt
      </button>
      <span className="cx-step-arrow" aria-hidden="true">→</span>
      <button
        type="button"
        className={`cx-step-btn ${step === 'pay' ? 'on' : ''}`}
        aria-current={step === 'pay' ? 'step' : undefined}
        disabled={!canPay}
        onClick={() => setStep('pay')}
      >
        <i>2</i> Take payment
      </button>
    </div>
  );
}

export default function AcceptPayment() {
  const { billId } = useParams();
  const [bill, setBill] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [step, setStep] = useState('receipt');
  const [billReadyForPayment, setBillReadyForPayment] = useState(false);
  const [f, setF] = useState({ cash: '', upi: '', card: '', ref: '', note: '' });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [justPaid, setJustPaid] = useState(false);
  const [roundUp, setRoundUp] = useState(false);

  const load = useCallback(async () => {
    const r = await api(`bills/${billId}/`);
    if (!r.ok) return setLoadErr(errorMessage(r.data, 'Bill not found'));
    setBill(r.data);
    setBillReadyForPayment(n(r.data.paid) > 0);
    const d = Object.fromEntries((r.data.draft || []).map((p) => [p.method, p]));
    let remainingDraft = Math.max(0, r2(n(r.data.total) - n(r.data.paid)));
    let draftAdjusted = false;
    const amounts = Object.fromEntries(METHODS.map(([method]) => {
      const saved = Math.max(0, n(d[method]?.amount));
      const amount = r2(Math.min(saved, remainingDraft));
      remainingDraft = r2(remainingDraft - amount);
      if (amount < saved) draftAdjusted = true;
      return [method, amount ? String(amount) : ''];
    }));
    setF({
      ...amounts,
      ref: d.upi?.reference ?? '',
      note: r.data.paymentNote || '',
    });
    setMsg(draftAdjusted
      ? 'Saved payment amounts were adjusted to the remaining balance.'
      : '');
  }, [billId]);
  useEffect(() => {
    setStep('receipt');
    setBillReadyForPayment(false);
    setJustPaid(false);
    load();
  }, [load]);

  if (loadErr) return <div className="cx"><div className="cx-alert">{loadErr}</div><Link to="/cashier" className="cx-btn sm light" style={{ marginTop: 14 }}>Back to billing</Link></div>;
  if (!bill) return <div className="cx"><div className="cx-empty">Loading bill...</div></div>;

  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErr(''); setMsg(''); };
  const o = bill.order;
  const kitchenWaiting = ['draft', 'new'].includes(o.status) || !o.acceptedAt;
  const total = roundUp ? Math.ceil(n(bill.total)) : n(bill.total);
  const allocated = r2(METHODS.reduce((sum, [k]) => sum + n(f[k]), 0));
  const alreadyPaid = n(bill.paid);
  const remaining = r2(total - alreadyPaid - allocated);
  const fill = (k) => () => { setF({ ...f, [k]: String(Math.max(0, r2(total - alreadyPaid - allocated + n(f[k])))) }); setErr(''); };
  const status = remaining === 0 && allocated > 0 ? ['ok', 'Bill fully paid after this payment'] : remaining > 0 && allocated > 0 ? ['warn', `${inr(remaining)} remaining after this payment`] : remaining > 0 ? ['warn', `${inr(remaining)} remaining`] : ['bad', `Over-allocated by ${inr(-remaining)}`];
  const upiNoRef = n(f.upi) > 0 && !f.ref.trim();
  const canRecord = billReadyForPayment && !kitchenWaiting && !busy && allocated > 0 && remaining >= 0;
  const printReceipt = () => {
    setBillReadyForPayment(true);
    window.print();
  };

  const send = async (draft) => {
    setBusy(true); setErr(''); setMsg('');
    const payments = [
      { method: 'cash', amount: n(f.cash) },
      { method: 'upi', amount: n(f.upi), ...(f.ref.trim() ? { reference: f.ref.trim() } : {}) },
      { method: 'card', amount: n(f.card) },
      { method: 'zomato', amount: n(f.zomato) },
      { method: 'swiggy', amount: n(f.swiggy) },
    ].filter((p) => p.amount > 0);
    const r = await api(`bills/${bill.id}/pay/`, { method: 'POST', body: { payments, note: f.note, draft, roundUp } });
    setBusy(false);
    if (!r.ok) return setErr(errorMessage(r.data));
    setBill(r.data);
    if (draft) { setMsg('Draft saved. The bill is still open.'); }
    else {
      setF({ cash: '', upi: '', card: '', zomato: '', swiggy: '', ref: '', note: r.data.paymentNote || '' });
      if (r.data.status === 'paid') setJustPaid(true);
      else setMsg(`Payment recorded successfully. Remaining balance: ${inr(r.data.remaining)}. The table moves to cleaning only after the full bill is settled.`);
    }
  };

  const head = (
    <div className="cx-head">
      <div>
        <h1>{step === 'receipt' ? 'Bill & Receipt' : 'Accept Payments'}</h1>
        <p>{step === 'receipt' ? 'Check the bill with the guest, print the receipt, then continue to payment.' : 'Record a bill paid using multiple methods, such as cash plus UPI.'}</p>
      </div>
      <div className="cx-pills"><span className="cx-pill">{longDate()}</span></div>
    </div>
  );

  // Paid / cancelled bills: read-only receipt
  if (bill.status !== 'open') {
    return (
      <div className="cx">
        <div className="cx-head">
          <div>
            <h1>Bill Receipt</h1>
            <p>Print or share this receipt. The bill is closed.</p>
          </div>
          <div className="cx-pills"><span className="cx-pill">{longDate()}</span></div>
        </div>
        <div className="cx-done">
          {bill.status === 'paid'
            ? <div className={`cx-alert ok`} style={{ marginTop: 0 }}>
                {justPaid ? 'Payment recorded. The order is marked paid.' : 'This bill is already paid.'}
                {justPaid && bill.order.orderType === 'dine_in' && bill.order.table
                  ? ` Table ${String(bill.order.table).padStart(2, '0')} has moved to cleaning.`
                  : ''}
              </div>
            : <div className="cx-alert" style={{ marginTop: 0 }}>This bill was cancelled. Payments are closed. <Link to={`/cashier/cancel/${bill.id}`}>View details</Link></div>}
        </div>
        <Receipt bill={bill} />
        <div className="cx-done" style={{ marginTop: 18 }}>
          {bill.status === 'paid' && !justPaid && <button type="button" className="cx-btn" onClick={() => window.print()}><Printer size={16} style={{ verticalAlign: '-3px', marginRight: 8 }} />Print receipt</button>}
          <Link to="/cashier" className="cx-btn light" style={{ marginTop: 10 }}>Back to billing</Link>
        </div>
      </div>
    );
  }

  // Step 1: bill preview + print, then next to payment
  if (step === 'receipt') {
    return (
      <div className="cx">
        {head}
        <BillSteps step={step} setStep={setStep} canPay={billReadyForPayment} />

        {kitchenWaiting && (
          <div className="cx-status warn" role="alert" style={{ marginTop: 0, marginBottom: 18 }}>
            Kitchen has not accepted this order yet. You can print the bill, but payment is locked until the kitchen accepts the ticket.
          </div>
        )}

        <div className="cx-preview">
          <div className="cx-preview-note">
            Check the bill with the guest and print the receipt before continuing to payment.
          </div>
          <Receipt bill={bill} />
          <div className="cx-preview-acts">
            {n(bill.paid) === 0 && (
              <button type="button" className="cx-btn gold" onClick={printReceipt}>
                <Printer size={16} /> Print receipt
              </button>
            )}
            <button type="button" className="cx-btn" disabled={!billReadyForPayment} onClick={() => setStep('pay')}>
              Next: Take payment
            </button>
            <Link to="/cashier" className="cx-btn light">Back to billing</Link>
          </div>
          {!billReadyForPayment && <p className="cx-note cx-payment-gate">Print the receipt to unlock payment.</p>}
        </div>
      </div>
    );
  }

  // Step 2: payment
  return (
    <div className="cx">
      {head}
      <BillSteps step={step} setStep={setStep} canPay={billReadyForPayment} />
      {kitchenWaiting && (
        <div className="cx-status warn" role="alert" style={{ marginTop: 0, marginBottom: 18 }}>
          Kitchen has not accepted this order yet. Payment is locked until the kitchen accepts the ticket.
        </div>
      )}
      <div className="cx-cols">
        <div className="cx-stack">
          <section className="cx-card gold">
            <div className="cx-card-head"><h3>Bill details</h3><span className="cx-chip">{o.orderType === 'dine_in' ? `Table ${String(o.table).padStart(2, '0')}` : o.label}</span><span className={`cx-chip ${kitchenWaiting ? 'warn' : 'ok'}`}>Kitchen · {kitchenWaiting ? 'pending' : o.status}</span></div>
            <div className="cx-row"><b>Order ID</b><b>{o.code}</b></div>
            <div className="cx-row"><b>Date &amp; time</b><b>{dateTime(bill.createdAt)}</b></div>
            <div className="cx-row"><b>Server</b><b>{o.waiterName}</b></div>
            <div className="cx-row"><b>Guests</b><b>{o.guests} {o.guests === 1 ? 'person' : 'people'}</b></div>
            <hr className="cx-hr" />
            <div className="cx-sub">Items</div>
            {o.items.map((i) => <div key={i.lineId || i.id} className="cx-row"><span><b>{i.name}{i.qty > 1 ? ` ×${i.qty}` : ''}</b><small style={{ display: 'block' }}>GST {i.gstPct ?? 0}% · {inr(lineGst(i))}</small></span><b>{inr(lineSubtotal(i))}</b></div>)}
            <div className="cx-row"><b>Items subtotal</b><b>{inr(bill.itemsTotal)}</b></div>
            <div className="cx-row"><b>Service charge ({bill.servicePct}%)</b><b>{inr(bill.serviceCharge)}</b></div>
            <GstBreakdown bill={bill} />
            <div className="cx-row"><b>Discount</b><b>{inr(bill.discount)}</b></div>
            <div className="cx-row total"><span>Total due</span><b>{inr(bill.total)}</b></div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}><input type="checkbox" checked={roundUp} onChange={(e) => setRoundUp(e.target.checked)} style={{ width: 'auto' }} /> Round up to next rupee ({inr(Math.ceil(n(bill.total)))})</label>
          </section>

          <section className="cx-card gold">
            <div className="cx-card-head"><h3>Payment allocations</h3>
              <small>{METHODS.filter(([k]) => n(f[k]) > 0).map(([, l]) => l).join(' + ') || 'None yet'}</small></div>
            {METHODS.filter(([k]) => n(f[k]) > 0).map(([k, label, sub]) => (
              <div key={k} className="cx-alloc"><div className="cx-av">{label[0]}</div><div><b>{label}</b><small>{sub}</small></div><b>{inr(n(f[k]))}</b></div>))}
            {allocated === 0 && <div className="cx-note">Enter amounts under Method details.</div>}
            <hr className="cx-hr" />
            <div className="cx-row light"><span>Previously paid</span><b>{inr(alreadyPaid)}</b></div>
            <div className="cx-row light"><span>This payment</span><b>{inr(allocated)}</b></div>
          </section>
        </div>

        <div className="cx-stack">
          <section className="cx-card gold">
            <h3 style={{ marginBottom: 6 }}>Method details</h3>
            {METHODS.map(([k, label]) => (
              <div key={k}>
                <div className="cx-lab"><label htmlFor={`m-${k}`}>{label} amount</label><button type="button" className="cx-fill" onClick={fill(k)}>Fill remaining</button></div>
                <div className="cx-money"><span>₹</span><input id={`m-${k}`} type="number" inputMode="decimal" min="0" step="0.01" value={f[k]} onChange={set(k)} placeholder="0" /></div>
              </div>))}
            <label htmlFor="ref">UPI reference{n(f.upi) > 0 ? ' (optional)' : ''}</label>
            <input id="ref" maxLength={60} value={f.ref} onChange={set('ref')} placeholder="e.g. UPI-10482" />
            {upiNoRef && <div className="cx-note">{inr(n(f.upi))} will be recorded as UPI without a reference. Add one if you have it.</div>}
            <label htmlFor="note">Payment note</label>
            <textarea id="note" maxLength={300} value={f.note} onChange={set('note')} placeholder="Optional" />
          </section>

          <section className="cx-card">
            <h3 style={{ marginBottom: 8 }}>Remaining balance</h3>
            <div className="cx-row light"><span>Total due</span><b>{inr(total)}</b></div>
            <div className="cx-row light"><span>Previously paid</span><b>{inr(alreadyPaid)}</b></div>
            <div className="cx-row light"><span>This payment</span><b>{inr(allocated)}</b></div>
            <div className="cx-row light"><span>Remaining after payment</span><b>{inr(Math.max(remaining, 0))}</b></div>
            <div className={`cx-status ${status[0]}`}>{status[1]}</div>
          </section>

          <section className="cx-card">
            <h3 style={{ marginBottom: 12 }}>Actions</h3>
            <button type="button" className="cx-btn" disabled={!canRecord} onClick={() => send(false)}>{busy ? 'Saving...' : 'Record payment'}</button>
            <button type="button" className="cx-btn light" disabled={!billReadyForPayment || kitchenWaiting || busy || allocated === 0 || remaining < 0} onClick={() => send(true)}>Save draft</button>
            <button type="button" className="cx-btn light" onClick={() => setStep('receipt')}>Back to bill &amp; print</button>
            {kitchenWaiting && <div className="cx-note">The cashier can record the payment only after the kitchen accepts this order.</div>}
            {err && <div className="cx-alert" role="alert">{err}</div>}
            {msg && <div className="cx-alert ok">{msg}</div>}
            <p className="cx-note">You can record UPI, cash, or card separately. Each recorded instalment is saved immediately; the bill stays pending until the full amount is paid.</p>
            <Link to={`/cashier/cancel/${bill.id}`} className="cx-fill" style={{ display: 'inline-block', marginTop: 10 }}>Cancel this bill</Link>
          </section>
        </div>
      </div>
    </div>
  );
}

function GstBreakdown({ bill }) {
  const rates = orderGstRates(bill.order);
  return (
    <>
      <div className="cx-row"><b>GST ({gstRateLabel(bill.order)})</b><b>{inr(bill.tax)}</b></div>
      {rates.length > 1 && rates.map((rate) => (
        <div key={rate.pct} className="cx-row cx-gst-detail"><span>{rate.pct}% on {inr(rate.taxable)}</span><span>{inr(rate.tax)}</span></div>
      ))}
    </>
  );
}

function Receipt({ bill }) {
  const o = bill.order;
  const { data: biz } = useApi('settings/');
  const pays = (bill.payments || []).filter((p) => !p.reversal);
  return (
    <div className="cx-receipt">
      <h3>{biz?.name || 'Lux Cafe'}</h3>
      {biz && <div className="mid">{[biz.address, biz.phone].filter(Boolean).join(' · ')}{biz.gstin && <><br />GSTIN {biz.gstin}</>}</div>}
      <div className="mid">{bill.number} · {o.code} · {o.orderType === 'dine_in' ? `Table ${o.table}` : o.label}<br />{dateTime(bill.paidAt || bill.createdAt)} · Server {o.waiterName}</div>
      {bill.status === 'open' && <div className="cx-rstamp">Payment pending</div>}
      <hr className="cx-hr" />
      {o.items.map((i) => <div key={i.lineId || i.id} className="cx-row"><span>{i.qty} × {i.name}<small style={{ display: 'block' }}>GST {i.gstPct ?? 0}% · {inr(lineGst(i))}</small></span><b>{inr(lineSubtotal(i))}</b></div>)}
      <div className="cx-row"><span>Items subtotal</span><span>{inr(bill.itemsTotal)}</span></div>
      <div className="cx-row"><span>Service charge ({bill.servicePct}%)</span><span>{inr(bill.serviceCharge)}</span></div>
      <GstBreakdown bill={bill} />
      {n(bill.discount) > 0 && <div className="cx-row"><span>Discount</span><span>-{inr(bill.discount)}</span></div>}
      <div className="cx-row total"><span>Total</span><b>{inr(bill.total)}</b></div>
      <hr className="cx-hr" />
      {pays.map((p) => <div key={p.id} className="cx-row"><span>{p.method.toUpperCase()}{p.reference ? ` (${p.reference})` : ''}</span><span>{inr(p.amount)}</span></div>)}
      {bill.paymentNote && <div className="cx-note">{bill.paymentNote}</div>}
      <div className="mid" style={{ marginTop: 12 }}>Thank you, visit again!</div>
    </div>
  );
}