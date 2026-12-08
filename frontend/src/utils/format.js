// frontend/src/utils/format.js
export const inr = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });
export const minsAgo = (ts) => Math.max(0, Math.round((Date.now() - ts) / 60000));
export const roundMoney = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const lineSubtotal = (item) => Number(item.unit ?? item.price) * Number(item.qty);
export const lineGst = (item) => Number(item.gstAmount ?? roundMoney(lineSubtotal(item) * Number(item.gstPct ?? 0) / 100));
export const lineTotal = (item) => Number(item.lineTotal ?? roundMoney(lineSubtotal(item) + lineGst(item)));
export const orderTotal = (o) => o.items.reduce((s, i) => s + lineSubtotal(i), 0);
export const orderGst = (o) => Number.isFinite(Number(o?.gst)) ? Number(o.gst) : o.items.reduce((s, i) => s + lineGst(i), 0);
export const orderTotalWithGst = (o) => Number.isFinite(Number(o?.totalWithGst)) ? Number(o.totalWithGst) : roundMoney(orderTotal(o) + orderGst(o));
export const orderGstPct = (o) => {
  if (Number.isFinite(Number(o?.gstPct))) return Number(o.gstPct);
  const subtotal = orderTotal(o);
  return subtotal ? roundMoney(orderGst(o) * 100 / subtotal) : 0;
};
export const orderGstRates = (o) => {
  if (Array.isArray(o?.gstRates) && o.gstRates.length) {
    return o.gstRates.map((row) => ({ pct: Number(row.gstPct), taxable: Number(row.taxable), tax: Number(row.tax) }));
  }
  const rates = new Map();
  o.items.forEach((item) => {
    const pct = Number(item.gstPct ?? 0);
    const row = rates.get(pct) || { pct, taxable: 0, tax: 0 };
    row.taxable = roundMoney(row.taxable + lineSubtotal(item));
    row.tax = roundMoney(row.tax + lineGst(item));
    rates.set(pct, row);
  });
  return [...rates.values()].sort((a, b) => a.pct - b.pct);
};
export const gstRateLabel = (o) => {
  const rates = orderGstRates(o).map((row) => Number(row.pct));
  if (!rates.length) return '0%';
  if (rates.length === 1) return `${rates[0]}%`;
  return `Mixed: ${rates.join('% + ')}%`;
};
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const dateTime = (iso) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const longDate = (d = new Date()) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

// "1h 05m" / "12m" from a start time in ms
export const elapsed = (since, now = Date.now()) => {
  const m = Math.max(0, Math.floor((now - since) / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
export const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '–');
export const STATIONS = { grill: 'Grill', main: 'Main Course', breakfast: 'Breakfast', beverage: 'Beverage', dessert: 'Dessert' };
// "Table 4" / "Takeaway" / "Delivery"
export const where = (o) => (o.orderType === 'dine_in' && o.table ? `Table ${o.table}` : o.orderType === 'takeaway' ? 'Takeaway' : 'Delivery');
// text under an item name: Large · Extra Cheese, Oat Milk
export const itemExtras = (i) => [i.variant, ...(i.addons || []).map((a) => a.name)].filter(Boolean).join(' · ');
export const shortDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
export const hhmm = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '–');
export const time12 = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '–');
export const hours = (h) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;
export const num = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });