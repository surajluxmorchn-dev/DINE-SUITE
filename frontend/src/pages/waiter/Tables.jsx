import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Armchair,
  ArrowRightLeft,
  ArrowUp,
  BellRing,
  BrushCleaning,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Layers3,
  Leaf,
  LockOpen,
  Merge,
  Play,
  Plus,
  Receipt,
  Scissors,
  UserRound,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import Modal from '../../components/Modal.jsx';
import { useTables } from '../../hooks/useTables.js';
import { api, errorMessage } from '../../services/api.js';
import { elapsed, inr, time12 } from '../../utils/format.js';
import './Tables.css';

const MAP_WIDTH = 760;
const MAP_HEIGHT = 570;
const STATUS = {
  available: { label: 'Available', tone: 'available' },
  occupied: { label: 'Occupied', tone: 'occupied' },
  billing_pending: { label: 'Billing', tone: 'billing' },
  reserved: { label: 'Reserved', tone: 'reserved' },
  cleaning: { label: 'Cleaning', tone: 'cleaning' },
  out_of_service: { label: 'Closed', tone: 'closed' },
};

function greeting(date) {
  const hour = date.getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function bookingTimeLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (value.includes('T') && !Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  }
  const match = value.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return value;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const suffix = match[3]?.toUpperCase();
  if (suffix === 'PM' && hour < 12) hour += 12;
  if (suffix === 'AM' && hour === 12) hour = 0;
  const period = hour >= 12 ? 'PM' : 'AM';
  return `${String(hour % 12 || 12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
}

function dateTimeLocalValue(timestamp) {
  const date = new Date(timestamp);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function tableCopy(table, now) {
  const order = table.order;
  if (order) {
    return {
      tag: elapsed(order.since, now),
      name: order.main ? order.waiterName : `Joined with T${order.mainTable}`,
      detail: `${order.guests} guests · #${order.kot}`,
    };
  }
  if (table.status === 'reserved') {
    return { tag: bookingTimeLabel(table.reservedAt) || 'Booked', name: table.reservedFor || 'Reserved guest', detail: 'Reservation' };
  }
  if (table.status === 'cleaning') {
    return { tag: 'Resetting', name: 'Being cleaned', detail: 'Mark ready when done' };
  }
  if (table.status === 'out_of_service') {
    return { tag: 'Closed', name: 'Out of service', detail: 'Not seating guests' };
  }
  return { tag: 'Open', name: 'Ready for guests', detail: 'Select to book this table' };
}

function layoutTables(tables) {
  const columns = Math.min(4, Math.max(tables.length, 1));
  const rows = Math.ceil(tables.length / columns);

  return tables.map((table, index) => {
    const row = Math.floor(index / columns);
    const rowStart = row * columns;
    const rowCount = Math.min(columns, tables.length - rowStart);
    const column = index - rowStart;
    const x = rowCount === 1 ? MAP_WIDTH / 2 : 110 + column * ((MAP_WIDTH - 220) / (rowCount - 1));
    const y = rows === 1 ? MAP_HEIGHT / 2 : 130 + row * ((MAP_HEIGHT - 260) / (rows - 1));
    return { ...table, x, y };
  });
}

function seatMarkers(table) {
  const count = Math.min(Math.max(Number(table.seats) || 1, 1), 8);
  if (count === 2) {
    return [
      { key: 0, style: { left: '9%', top: '50%' } },
      { key: 1, style: { left: '91%', top: '50%' } },
    ];
  }

  const topCount = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, index) => {
    const top = index < topCount;
    const edgeIndex = top ? index : index - topCount;
    const edgeCount = top ? topCount : count - topCount;
    return {
      key: index,
      style: {
        left: `${28 + (edgeCount === 1 ? 24 : edgeIndex * (48 / (edgeCount - 1)))}%`,
        top: top ? '10%' : '90%',
      },
    };
  });
}

function Plant({ className }) {
  return (
    <span className={`wm-plant ${className}`} aria-hidden="true">
      <Leaf size={31} strokeWidth={1.7} />
      <Leaf size={23} strokeWidth={1.7} />
      <i />
    </span>
  );
}

export default function Tables() {
  const { tables, loading, reload } = useTables();
  const nav = useNavigate();
  const [floor, setFloor] = useState('');
  const [pick, setPick] = useState(null);
  const [mode, setMode] = useState('');
  const [sel, setSel] = useState([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [bookingTable, setBookingTable] = useState('');
  const [bookingTouched, setBookingTouched] = useState(false);
  const [partySize, setPartySize] = useState(2);
  const [bookingDate, setBookingDate] = useState('');
  const [bookingTime, setBookingTime] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [bookingNotice, setBookingNotice] = useState('');
  const [bookingPulse, setBookingPulse] = useState(null);
  const [readyPulse, setReadyPulse] = useState(null);
  const [readyNotice, setReadyNotice] = useState('');
  const bookingDateInput = useRef(null);
  const bookingTimeInput = useRef(null);
  const previousStatuses = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!previousStatuses.current) {
      previousStatuses.current = new Map(tables.map((table) => [table.number, table.status]));
      return;
    }

    let newlyBooked = null;
    let newlyReady = null;
    tables.forEach((table) => {
      const previous = previousStatuses.current.get(table.number);
      if (table.status === 'reserved' && previous !== 'reserved') newlyBooked = table.number;
      if (table.status === 'available' && previous === 'cleaning') newlyReady = table.number;
    });
    previousStatuses.current = new Map(tables.map((table) => [table.number, table.status]));

    if (newlyBooked !== null) {
      setBookingPulse(newlyBooked);
      const timer = setTimeout(() => setBookingPulse(null), 2600);
      return () => clearTimeout(timer);
    }
    if (newlyReady !== null) {
      setReadyPulse(newlyReady);
      setReadyNotice(`Table T${String(newlyReady).padStart(2, '0')} is clean and ready for new guests.`);
      const timer = setTimeout(() => setReadyPulse(null), 2600);
      return () => clearTimeout(timer);
    }
  }, [tables]);

  const floors = useMemo(() => [...new Set(tables.map((table) => table.floor).filter(Boolean))], [tables]);

  useEffect(() => {
    if (floors.length && !floors.includes(floor)) setFloor(floors[0]);
  }, [floor, floors]);

  const activeFloor = floor || floors[0] || '';
  const floorTables = useMemo(
    () => activeFloor ? tables.filter((table) => table.floor === activeFloor) : tables,
    [activeFloor, tables],
  );
  const layout = useMemo(() => layoutTables(floorTables), [floorTables]);
  const bookableTables = useMemo(() => floorTables.filter((table) => table.status === 'available'), [floorTables]);
  const selectedBooking = bookableTables.find((table) => table.number === bookingTable) || bookableTables[0];
  const maxPartySize = Math.max(Number(selectedBooking?.seats) || 1, 1) + 1;
  const partySizes = Array.from({ length: maxPartySize }, (_, index) => index + 1);
  const selected = tables.find((table) => table.number === pick);
  const selectedOrder = selected?.order;
  const selectedCopy = selected ? tableCopy(selected, now) : null;
  const free = tables.filter((table) => !table.order && ['available', 'reserved'].includes(table.status) && table.number !== pick);
  const count = (status) => floorTables.filter((table) => table.status === status).length;
  const date = new Date(now);
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  const currentDateTime = dateTimeLocalValue(now);
  const bookingDateMin = currentDateTime.slice(0, 10);
  const bookingTimeMin = bookingDate === bookingDateMin ? currentDateTime.slice(11, 16) : undefined;
  const bookingDateTime = bookingDate && bookingTime ? `${bookingDate}T${bookingTime}` : '';
  const openBookingPicker = (inputRef) => {
    const input = inputRef.current;
    if (typeof input?.showPicker === 'function') {
      input.showPicker();
    } else {
      input?.focus();
    }
  };

  useEffect(() => {
    if (selectedBooking?.number !== bookingTable) {
      setBookingTable(selectedBooking?.number ?? '');
      if (selectedBooking) {
        setPartySize((current) => Math.min(Number(current) || 1, Number(selectedBooking.seats) + 1));
      }
    }
  }, [bookingTable, selectedBooking]);

  const close = () => {
    setPick(null);
    setMode('');
    setSel([]);
    setText('');
    setErr('');
  };

  const run = async (path, body) => {
    setBusy(true);
    setErr('');
    const result = await api(path, { method: 'POST', body });
    setBusy(false);
    if (!result.ok) return setErr(errorMessage(result.data));
    await reload();
    close();
  };

  const chooseTable = (table) => {
    if (table.status === 'available') {
      setBookingTable(table.number);
      setBookingTouched(true);
      setPartySize(Math.max(Number(table.seats) || 1, 1));
      setBookingNotice('');
      setBookingError('');
      return;
    }
    setPick(table.number);
  };

  const confirmBooking = async () => {
    const table = tables.find((item) => item.number === bookingTable);
    if (!table || table.status !== 'available') {
      setBookingError('Choose an available table to continue.');
      return;
    }
    if (!bookingDateTime) {
      setBookingError('Choose a booking date and time to continue.');
      return;
    }
    const selectedTime = new Date(bookingDateTime);
    const currentMinute = Math.floor(Date.now() / 60000) * 60000;
    if (Number.isNaN(selectedTime.getTime()) || selectedTime.getTime() < currentMinute) {
      setBookingError('Choose a booking date and time that is not in the past.');
      return;
    }
    const maxForTable = Number(table.seats) + 1;
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > maxForTable) {
      setBookingError(`Table T${table.number} allows up to ${maxForTable} people (${table.seats} seats + 1 extra).`);
      return;
    }

    setBusy(true);
    setBookingError('');
    setBookingNotice('');
    const result = await api(`tables/${table.number}/status/`, {
      method: 'POST',
      body: {
        status: 'reserved',
        reservedFor: customerName.trim(),
        reservedAt: bookingDateTime,
        partySize,
      },
    });
    setBusy(false);

    if (!result.ok) {
      setBookingError(errorMessage(result.data));
      return;
    }

    setBookingNotice(`T${String(table.number).padStart(2, '0')} booked${customerName.trim() ? ` for ${customerName.trim()}` : ''} at ${bookingTimeLabel(bookingDateTime)}.`);
    setCustomerName('');
    await reload();
  };

  return (
    <div className="wm">
      <header className="wm-header">
        <div className="wm-heading">
          <span className="wm-kicker"><i aria-hidden="true" />Floor service</span>
          <h1>{greeting(date)}, Waiter!</h1>
          <p>Manage reservations, seating and table turnover in real time.</p>
        </div>
        <div className="wm-header-tools">
          <div className="wm-date-pill">
            <CalendarDays size={17} aria-hidden="true" />
            <span>{dateLabel}</span>
            <b>{time12(now)}</b>
          </div>
        </div>
      </header>

      <section className="wm-stats" aria-label="Table summary">
        <article className="wm-stat total">
          <span className="wm-stat-icon"><Armchair size={25} aria-hidden="true" /></span>
          <div><strong>{floorTables.length}</strong><span>Total Tables</span></div>
        </article>
        <article className="wm-stat available">
          <span className="wm-stat-icon"><CheckCircle2 size={25} aria-hidden="true" /></span>
          <div><strong>{count('available')}</strong><span>Available</span></div>
        </article>
        <article className="wm-stat occupied">
          <span className="wm-stat-icon"><Clock3 size={25} aria-hidden="true" /></span>
          <div><strong>{count('occupied') + count('billing_pending')}</strong><span>Occupied</span></div>
        </article>
        <article className="wm-stat reserved">
          <span className="wm-stat-icon"><CalendarDays size={25} aria-hidden="true" /></span>
          <div><strong>{count('reserved')}</strong><span>Reserved</span></div>
        </article>
        <article className="wm-stat cleaning">
          <span className="wm-stat-icon"><BrushCleaning size={25} aria-hidden="true" /></span>
          <div><strong>{count('cleaning')}</strong><span>Cleaning</span></div>
        </article>
      </section>

      {readyNotice && (
        <div className="wm-success-toast" role="status">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{readyNotice}</span>
          <button type="button" onClick={() => setReadyNotice('')} aria-label="Dismiss ready notification"><X size={16} /></button>
        </div>
      )}

      <div className="wm-workspace">
        <section className="wm-floor-card" aria-label={`${activeFloor || 'Restaurant'} table map`}>
          <header className="wm-floor-head">
            <label className="wm-floor-select">
              <Layers3 size={19} aria-hidden="true" />
              <select value={activeFloor} onChange={(event) => { setFloor(event.target.value); setBookingTable(''); setBookingTouched(false); setBookingNotice(''); setBookingError(''); }} aria-label="Select floor">
                {floors.length === 0 && <option value="">Restaurant Floor</option>}
                {floors.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </label>
            <div className="wm-legend" aria-label="Table status legend">
              <span><i className="available" />Available</span>
              <span><i className="occupied" />Occupied</span>
              <span><i className="reserved" />Reserved</span>
              <span><i className="cleaning" />Cleaning</span>
            </div>
          </header>

          {loading && tables.length === 0 ? (
            <div className="wm-loading">Loading restaurant floor…</div>
          ) : (
            <div className="wm-map-scroll">
            <div className="wm-floor-map">
              <span className="wm-map-grid" aria-hidden="true" />
              <span className="wm-door" aria-hidden="true"><i /></span>
              <Plant className="wm-plant-one" />
              <Plant className="wm-plant-two" />
              <Plant className="wm-plant-three" />
              <Plant className="wm-plant-four" />

              {layout.map((table) => {
                const status = STATUS[table.status] || STATUS.out_of_service;
                const copy = tableCopy(table, now);
                return (
                  <button
                    key={table.number}
                    type="button"
                    className={`wm-table ${status.tone} ${bookingTouched && bookingTable === table.number ? 'selected' : ''} ${bookingPulse === table.number ? 'just-booked' : ''} ${readyPulse === table.number ? 'just-ready' : ''}`}
                    style={{ left: `${(table.x / MAP_WIDTH) * 100}%`, top: `${(table.y / MAP_HEIGHT) * 100}%` }}
                    onClick={() => chooseTable(table)}
                    aria-label={`Table ${table.number}, ${status.label}, ${table.seats} seats. ${copy.name}. ${copy.detail}`}
                  >
                    <span className="wm-seats" aria-hidden="true">
                      {seatMarkers(table).map((seat) => <i key={seat.key} style={seat.style} />)}
                    </span>
                    <span className="wm-table-surface">
                      <strong>T{String(table.number).padStart(2, '0')}</strong>
                      <span>{status.label}</span>
                    </span>
                  </button>
                );
              })}

              {floorTables.length === 0 && (
                <div className="wm-map-empty">
                  <Armchair size={28} aria-hidden="true" />
                  <strong>No tables yet</strong>
                  <span>Ask a manager to set up the dining room.</span>
                </div>
              )}

              <div className="wm-entrance" aria-hidden="true">
                <ArrowUp size={16} />
                <span>Entrance</span>
              </div>
            </div>
            </div>
          )}
        </section>

        <aside className="wm-booking-card" aria-label="Book a table">
          <div className="wm-booking-head">
            <span><CalendarCheck2 size={21} aria-hidden="true" /></span>
            <div>
              <h2>Book Table</h2>
              <p>Reserve an available table for your guests.</p>
            </div>
          </div>

          {bookingNotice && <div className="wm-booking-notice" role="status"><CheckCircle2 size={16} aria-hidden="true" />{bookingNotice}</div>}
          {bookingError && <div className="wm-error" role="alert">{bookingError}</div>}

          <label className="wm-field">
            <span>Select Table</span>
            <div className="wm-control">
              <Armchair size={17} aria-hidden="true" />
              <select value={bookingTable} onChange={(event) => {
                const nextNumber = Number(event.target.value);
                const next = bookableTables.find((table) => table.number === nextNumber);
                setBookingTable(nextNumber);
                if (next) setPartySize((current) => Math.min(Number(current) || 1, Number(next.seats) + 1));
                setBookingTouched(true);
                setBookingNotice('');
                setBookingError('');
              }} disabled={!bookableTables.length}>
                {bookableTables.length === 0 && <option value="">No available tables</option>}
                {bookableTables.map((table) => <option key={table.number} value={table.number}>T{table.number} - Available</option>)}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </div>
          </label>

          <label className="wm-field">
            <span>Party Size</span>
            <div className="wm-control">
              <Users size={17} aria-hidden="true" />
              <select value={partySize} onChange={(event) => setPartySize(Number(event.target.value))}>
                {partySizes.map((size) => <option key={size} value={size}>{size} {size === 1 ? 'Person' : 'People'}</option>)}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </div>
          </label>

          <div className="wm-booking-date-time-fields">
            <label className="wm-field">
              <span>Booking Date</span>
              <div className="wm-control wm-date-time-control">
                <input ref={bookingDateInput} type="date" value={bookingDate} min={bookingDateMin} onChange={(event) => setBookingDate(event.target.value)} />
                <button type="button" aria-label="Open booking date picker" onClick={() => openBookingPicker(bookingDateInput)}>
                  <CalendarDays size={16} aria-hidden="true" />
                </button>
              </div>
            </label>

            <label className="wm-field">
              <span>Booking Time</span>
              <div className="wm-control wm-date-time-control">
                <input ref={bookingTimeInput} type="time" value={bookingTime} min={bookingTimeMin} onChange={(event) => setBookingTime(event.target.value)} />
                <button type="button" aria-label="Open booking time picker" onClick={() => openBookingPicker(bookingTimeInput)}>
                  <Clock3 size={16} aria-hidden="true" />
                </button>
              </div>
            </label>
          </div>
          <small className="wm-booking-time-summary">
            {bookingDateTime ? bookingTimeLabel(bookingDateTime) : 'Choose any future date and time'}
          </small>

          <label className="wm-field">
            <span>Customer Name <small>(Optional)</small></span>
            <div className="wm-control">
              <UserRound size={17} aria-hidden="true" />
              <input maxLength={80} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Enter customer name" />
            </div>
          </label>

          <button type="button" className="wm-confirm" disabled={busy || !bookingTable || !bookingDateTime} onClick={confirmBooking}>
            <CalendarCheck2 size={18} aria-hidden="true" />
            {busy ? 'Booking…' : 'Confirm Booking'}
          </button>

          {selectedBooking && (
            <button type="button" className="wm-start-order" onClick={() => nav(`/waiter/new-order?table=${selectedBooking.number}`)}>
              <Utensils size={15} aria-hidden="true" />Start an order for T{String(selectedBooking.number).padStart(2, '0')}
            </button>
          )}
        </aside>
      </div>

      {selected && (
        <Modal title={`Table T${String(selected.number).padStart(2, '0')}`} subtitle={`${STATUS[selected.status]?.label || selected.status} · ${selected.seats} seats · ${selected.floor}`} onClose={close}>
          <div className="wm-sheet">
            <div className="wm-detail-summary">
              <span className={`wm-detail-icon ${STATUS[selected.status]?.tone || 'closed'}`}><Utensils size={22} aria-hidden="true" /></span>
              <div>
                <span className={`wm-status-pill ${STATUS[selected.status]?.tone || 'closed'}`}>{STATUS[selected.status]?.label || selected.status}</span>
                <h4>{selectedCopy.name}</h4>
                <p>{selectedCopy.detail}</p>
              </div>
            </div>

            {selectedOrder && (
              <div className="wm-order-info">
                <div><span>Order</span><b>#{selectedOrder.kot} · {selectedOrder.status}</b></div>
                <div><span>Guests / waiter</span><b>{selectedOrder.guests} · {selectedOrder.waiterName}</b></div>
                <div><span>Seated for</span><b>{elapsed(selectedOrder.since, now)}</b></div>
                <div><span>Running total</span><b>{inr(selectedOrder.total)}</b></div>
                {selectedOrder.combinedWith.length > 0 && (
                  <div className="wide"><span>Combined</span><b>T{selectedOrder.mainTable} + {selectedOrder.combinedWith.map((number) => `T${number}`).join(', ')}</b></div>
                )}
              </div>
            )}

            {selected.status === 'cleaning' && (
              <div className="wm-cleaning-panel">
                <span><BrushCleaning size={22} aria-hidden="true" /></span>
                <div>
                  <b>Finishing cleanup?</b>
                  <p>Reset the table, then confirm below. It will immediately become available for new guests.</p>
                </div>
              </div>
            )}

            {mode === '' && (
              <div className="wm-actions">
                {selected.status === 'reserved' && <>
                  <button type="button" className="wm-btn primary" onClick={() => nav(`/waiter/new-order?table=${selected.number}`)}><Play size={16} />Start order</button>
                  <button type="button" className="wm-btn" onClick={() => run(`tables/${selected.number}/status/`, { status: 'available' })}><LockOpen size={16} />Release reservation</button>
                </>}
                {selected.status === 'cleaning' && <button type="button" className="wm-btn primary cleaning-complete" disabled={busy} onClick={() => run(`tables/${selected.number}/status/`, { status: 'available' })}><Check size={16} />{busy ? 'Making ready…' : 'Cleaning complete — Mark ready'}</button>}
                {selectedOrder && <>
                  <button type="button" className="wm-btn primary" onClick={() => nav(`/waiter/orders?focus=${selectedOrder.id}`)}><Receipt size={16} />View order</button>
                  <button type="button" className="wm-btn" onClick={() => nav(`/waiter/new-order?order=${selectedOrder.id}`)}><Plus size={16} />Add items</button>
                  {selectedOrder.main && <>
                    <button type="button" className="wm-btn" onClick={() => setMode('transfer')}><ArrowRightLeft size={16} />Transfer table</button>
                    {selectedOrder.combinedWith.length ? (
                      <button type="button" className="wm-btn" onClick={() => run(`orders/${selectedOrder.id}/combine/`, { split: true })}><Scissors size={16} />Split tables</button>
                    ) : (
                      <button type="button" className="wm-btn" onClick={() => setMode('combine')}><Merge size={16} />Combine tables</button>
                    )}
                    {!selectedOrder.billRequested && <button type="button" className="wm-btn warm" onClick={() => setMode('bill')}><BellRing size={16} />Request bill</button>}
                  </>}
                  {selectedOrder.billRequested && <span className="wm-bill-badge"><i aria-hidden="true" />Bill requested</span>}
                </>}
                {selected.status === 'out_of_service' && <p className="wm-note">This table is not available for seating. Ask a manager to bring it back into service.</p>}
              </div>
            )}

            {mode === 'transfer' && <>
              <p className="wm-note">Move this order to a free table.</p>
              <div className="wm-picker">
                {free.map((table) => (
                  <button key={table.number} type="button" className={`wm-pick ${sel[0] === table.number ? 'active' : ''}`} onClick={() => setSel([table.number])}>
                    T{table.number}<small>{table.seats} seats · {table.floor}</small>
                  </button>
                ))}
                {free.length === 0 && <div className="wm-none">No free tables</div>}
              </div>
              <div className="wm-field"><label>Reason (optional)</label><input maxLength={200} value={text} onChange={(event) => setText(event.target.value)} /></div>
            </>}

            {mode === 'combine' && <>
              <p className="wm-note">Select the tables to join. Total seats: {selected.seats + free.filter((table) => sel.includes(table.number)).reduce((sum, table) => sum + table.seats, 0)}</p>
              <div className="wm-picker">
                {free.map((table) => (
                  <button key={table.number} type="button" className={`wm-pick ${sel.includes(table.number) ? 'active' : ''}`} onClick={() => setSel((current) => current.includes(table.number) ? current.filter((number) => number !== table.number) : [...current, table.number])}>
                    T{table.number}<small>{table.seats} seats · {table.floor}</small>
                  </button>
                ))}
                {free.length === 0 && <div className="wm-none">No free tables</div>}
              </div>
              <div className="wm-field"><label>Reason (optional)</label><input maxLength={200} value={text} onChange={(event) => setText(event.target.value)} /></div>
            </>}

            {mode === 'bill' && (
              <div className="wm-field"><label>Note for the cashier (optional)</label><input maxLength={200} value={text} placeholder="e.g. Guest is ready to pay" onChange={(event) => setText(event.target.value)} /></div>
            )}

            {err && <div className="wm-error" role="alert">{err}</div>}

            {mode && (
              <div className="wm-modal-foot">
                <button type="button" className="wm-btn" onClick={() => { setMode(''); setErr(''); }}>Back</button>
                {mode === 'transfer' && <button type="button" className="wm-btn primary" disabled={busy || !sel.length} onClick={() => run(`orders/${selectedOrder.id}/transfer/`, { toTable: sel[0], reason: text })}><ArrowRightLeft size={16} />Transfer</button>}
                {mode === 'combine' && <button type="button" className="wm-btn primary" disabled={busy || !sel.length} onClick={() => run(`orders/${selectedOrder.id}/combine/`, { tables: sel, reason: text })}><Merge size={16} />Combine</button>}
                {mode === 'bill' && <button type="button" className="wm-btn primary" disabled={busy} onClick={() => run(`orders/${selectedOrder.id}/request-bill/`, { note: text })}><BellRing size={16} />Request bill</button>}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
