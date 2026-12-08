import { useState } from 'react';
import {
  AlertCircle,
  CalendarCheck2,
  CalendarDays,
  Clock3,
  LogIn,
  LogOut,
  Timer,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage } from '../../services/api.js';
import { time12 } from '../../utils/format.js';
import MonthlyAttendance from '../staff/MonthlyAttendance.jsx';
import './CashierAttendance.css';

const pad = (value) => String(value).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const todayIso = () => iso(new Date());
const daysAgo = (count) => {
  const date = new Date();
  date.setDate(date.getDate() - count);
  return iso(date);
};
const duration = (hours) => {
  const minutes = Math.max(0, Math.round(Number(hours || 0) * 60));
  return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
};
const rowDate = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});
const fullDate = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
export default function CashierAttendance() {
  const [range, setRange] = useState(7);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const from = daysAgo(range - 1);
  const to = todayIso();
  const { data, loading, error, reload } = useApi(`staff/me/?from=${from}&to=${to}`, { poll: 30000 });

  const history = data?.history || [];
  const todayRecords = history.filter((record) => record.date === data?.today);
  const latestToday = todayRecords[0];
  const onDuty = Boolean(data?.open);
  const checkedIn = data?.open?.in || latestToday?.in;
  const checkedOut = onDuty ? null : latestToday?.out;
  const workedHours = onDuty
    ? Number(data.open.hours || 0)
    : todayRecords.reduce((sum, record) => sum + Number(record.hours || 0), 0);
  const totalHours = history.reduce((sum, record) => sum + Number(record.hours || 0), 0);
  const lateDays = history.filter((record) => Number(record.late) > 0).length;
  const dailyHours = history.reduce((totals, record) => {
    totals[record.date] = (totals[record.date] || 0) + Number(record.hours || 0);
    return totals;
  }, {});
  const dailyTarget = 9;
  const presentDays = Object.values(dailyHours).filter((dailyTotal) => dailyTotal >= dailyTarget).length;
  const targetProgress = Math.min(100, Math.round((workedHours / dailyTarget) * 100));

  const clockAction = async () => {
    setBusy(true);
    setActionError('');
    const result = await api(onDuty ? 'staff/clock-out/' : 'staff/clock-in/', { method: 'POST' });
    setBusy(false);
    if (!result.ok) setActionError(errorMessage(result.data));
    await reload();
  };

  if (loading && !data) {
    return <div className="ca-page"><div className="ca-state">Loading attendance...</div></div>;
  }

  if (!data) {
    return (
      <div className="ca-page">
        <div className="ca-state error"><AlertCircle size={22} />{error || 'Could not load attendance.'}</div>
      </div>
    );
  }

  const stats = [
    { icon: Timer, label: 'Hours today', value: duration(workedHours), note: `${targetProgress}% of 9h target`, tone: 'gold' },
    { icon: CalendarCheck2, label: 'Days present', value: presentDays, note: `Last ${range} days`, tone: 'green' },
    { icon: Clock3, label: 'Total hours', value: duration(totalHours), note: `Last ${range} days`, tone: 'blue' },
    { icon: AlertCircle, label: 'Late check-ins', value: lateDays, note: `Last ${range} days`, tone: 'rose' },
  ];

  return (
    <div className="ca-page">
      <header className="ca-header">
        <div>
          <span className="ca-eyebrow">Staff workspace</span>
          <h1>Attendance</h1>
          <p>Clock in, track working hours and review your attendance history.</p>
        </div>
        <div className="ca-date-card">
          <span><CalendarDays size={20} /></span>
          <div><b>{fullDate(data.today)}</b><small>{onDuty ? 'You are currently on duty' : 'You are off duty'}</small></div>
        </div>
      </header>

      <section className="ca-stats" aria-label="Attendance summary">
        {stats.map(({ icon: Icon, label, value, note, tone }) => (
          <article className={`ca-stat ${tone}`} key={label}>
            <span className="ca-stat-icon"><Icon size={20} /></span>
            <div><small>{label}</small><b>{value}</b><span>{note}</span></div>
          </article>
        ))}
      </section>

      {(actionError || error) && <div className="ca-alert" role="alert"><AlertCircle size={17} />{actionError || error}</div>}

      <div className="ca-main-grid">
        <section className="ca-card ca-today-card">
          <div className="ca-card-head">
            <div><span><Clock3 size={19} /></span><h2>Today’s attendance</h2></div>
            <span className={`ca-status ${onDuty ? 'live' : ''}`}><i />{onDuty ? 'On duty' : 'Off duty'}</span>
          </div>

          <div className="ca-today-body">
            <div className={`ca-work-ring${onDuty ? ' live' : ''}`} style={{ '--progress': `${targetProgress}%` }} role="img" aria-label={`${targetProgress}% of daily target`}>
              <div><strong>{duration(workedHours)}</strong><span>worked today</span></div>
            </div>

            <div className="ca-punch-list">
              <div className={onDuty ? 'active live' : checkedIn ? 'active' : ''}>
                <span className="ca-punch-icon in"><LogIn size={18} /></span>
                <span><small>Check-in</small><b>{checkedIn ? time12(checkedIn) : 'Not clocked in'}</b></span>
              </div>
              <div className={checkedOut ? 'active out' : ''}>
                <span className="ca-punch-icon out"><LogOut size={18} /></span>
                <span><small>Check-out</small><b>{checkedOut ? time12(checkedOut) : onDuty ? 'Working now' : 'Not clocked out'}</b></span>
              </div>
            </div>
          </div>

          <div className="ca-target-row">
            <span>Daily target <b>9 hours</b></span>
            <span>{workedHours >= dailyTarget ? 'Target reached' : `${duration(dailyTarget - workedHours)} remaining`}</span>
          </div>

          <button type="button" className={`ca-clock-button ${onDuty ? 'out' : ''}`} disabled={busy} onClick={clockAction}>
            {onDuty ? <LogOut size={18} /> : <LogIn size={18} />}
            {busy ? 'Saving...' : onDuty ? 'Clock out' : 'Clock in'}
          </button>
        </section>
      </div>

      <section className="ca-card ca-history-card">
        <div className="ca-card-head ca-history-head">
          <div><span><CalendarDays size={19} /></span><h2>Attendance history</h2></div>
          <div className="ca-range-tabs" aria-label="Attendance range">
            {[7, 14, 30].map((count) => (
              <button key={count} type="button" className={range === count ? 'active' : ''} onClick={() => setRange(count)}>
                {count} days
              </button>
            ))}
          </div>
        </div>

        {history.length === 0 ? (
          <div className="ca-empty">
            <span><CalendarCheck2 size={28} /></span>
            <b>No attendance records yet</b>
            <p>Clock in to start building your attendance history.</p>
          </div>
        ) : (
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead>
                <tr><th>Date</th><th>Check-in</th><th>Check-out</th><th>Working hours</th><th>Status</th></tr>
              </thead>
              <tbody>
                {history.map((record) => (
                  <tr key={record.id}>
                    <td><b>{rowDate(record.date)}</b>{record.date === data.today && <span className="ca-today-tag">Today</span>}</td>
                    <td>{time12(record.in)}</td>
                    <td>{record.out ? time12(record.out) : '—'}</td>
                    <td><b>{duration(record.hours)}</b></td>
                    <td>
                      <span className={`ca-record-status ${record.open ? 'live' : Number(record.late) > 0 ? 'late' : ''}`}>
                        <i />{record.open ? 'On duty' : dailyHours[record.date] >= dailyTarget ? 'Present' : 'Half Day'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <MonthlyAttendance self />
    </div>
  );
}
