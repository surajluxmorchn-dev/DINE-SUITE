import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useNotifications } from '../../hooks/useNotifications.js';
import { clock } from '../../utils/format.js';
import './NotificationBell.css';

const ICON = { reservation_overdue: '⏰', new_order: '🧾', ready: '✅', bill_request: '💳', unavailable: '⚠️', transfer: '🔁', hold: '⏸️', low_stock: '📦', task: '✅', shift: '🕒' };

function notificationTarget(note, role) {
  if (note.kind === 'low_stock') {
    if (role === 'kitchen') return '/kitchen/stock';
    if (role === 'manager') return '/manager/stock-alerts';
    return `/${role}`;
  }
  if (note.kind === 'reservation_overdue') {
    return role === 'manager' ? '/manager/tables-setup' : `/${role}`;
  }
  if (note.orderId) {
    if (note.kind === 'bill_request') return role === 'cashier' ? '/cashier' : `/${role}`;
    if (note.kind === 'ready') return role === 'waiter' ? `/waiter/orders?focus=${note.orderId}` : `/${role}`;
    return role === 'kitchen' ? '/kitchen' : role === 'waiter' ? `/waiter/orders?focus=${note.orderId}` : `/${role}`;
  }
  return `/${role}`;
}

export default function NotificationBell() {
  const { unread, items, markRead } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div className="bell" ref={box}>
      <button type="button" className="topbar-icon-button bell-btn" onClick={() => setOpen((v) => !v)} aria-label={`Notifications, ${unread} unread`}>
        <Bell size={20} />
        {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-menu" role="menu">
          <div className="bell-head"><b>Notifications</b>
            {unread > 0 && <button type="button" onClick={() => markRead()}>Mark all read</button>}</div>
          {items.length === 0 ? <div className="bell-empty">Nothing new</div> : items.map((n) => (
            <button type="button" key={n.id} className={`bell-row ${n.read ? '' : 'new'}`} onClick={() => {
              if (!n.read) markRead([n.id]);
              const role = location.pathname.split('/')[1] || 'waiter';
              navigate(notificationTarget(n, role));
              setOpen(false);
            }}>
              <span>{ICON[n.kind] || '🔔'}</span><span>{n.message}<small>{clock(n.at)}</small></span>
            </button>))}
        </div>)}
    </div>
  );
}
