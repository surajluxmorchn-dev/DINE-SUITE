import { itemExtras } from '../../utils/format.js';

// One line of a kitchen ticket: qty x name, size/add-ons, the waiter's note for that dish
export function TicketItem({ i, right }) {
  return (
    <div className="kt-item">
      <div><b>{i.qty} ×</b> {i.name}{itemExtras(i) && <small> · {itemExtras(i)}</small>}
        {i.note && <div className="kt-note">📝 {i.note}</div>}</div>
      {right}
    </div>
  );
}

// minutes left / over for the slowest open dish of the ticket
export function lateness(o, now = Date.now()) {
  const open = o.items.filter((i) => ['pending', 'preparing'].includes(i.status));
  if (!open.length) return { late: false, over: 0 };
  const target = Math.max(...open.map((i) => i.targetMin || 10));
  const mins = Math.floor((now - o.createdAt) / 60000);
  return { late: mins > target, over: mins - target, mins };
}
