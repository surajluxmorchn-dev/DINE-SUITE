import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CalendarRange, Clock3, RefreshCw, Timer, UsersRound } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { clock } from '../../utils/format.js';
import './ManagerShiftDashboard.css';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const addDays = (date, amount) => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + amount);
  return iso(d);
};

const mondayOf = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};

const dateLabel = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});

const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

const ROLE_LABEL = {
  owner: 'Owner',
  manager: 'Manager',
  admin: 'Admin',
  waiter: 'Waiter',
  kitchen: 'Kitchen',
  cashier: 'Cashier',
};

const ROLE_ORDER = ['manager', 'admin', 'waiter', 'kitchen', 'cashier'];
const roleKey = (role) => (ROLE_LABEL[role] ? role : 'other');

const STATUS_TONE = {
  working: 'active',
  starting: 'upcoming',
  upcoming: 'upcoming',
  scheduled: 'upcoming',
  late: 'late',
  ended: 'ended',
  completed: 'ended',
};

const timeLabel = (value) => {
  const [rawH, rawM] = String(value || '00:00').split(':').map(Number);
  const h = Number.isFinite(rawH) ? Math.min(Math.max(rawH, 0), 23) : 0;
  const m = Number.isFinite(rawM) ? Math.min(Math.max(rawM, 0), 59) : 0;
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
};

const durationLabel = (minutes) => {
  const total = Math.max(0, Math.trunc(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const remainingMinutes = total % 60;
  return `${hours}h${remainingMinutes ? ` ${remainingMinutes}m` : ''}`;
};

const asList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

export default function ManagerShiftDashboard() {
  const [mode, setMode] = useState('week');
  const [weekOffset, setWeekOffset] = useState(0);
  const [role, setRole] = useState('all');
  const [date, setDate] = useState('all');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const today = iso(now);
  const start = useMemo(() => {
    if (mode === 'day') return date || today;
    return addDays(mondayOf(now), weekOffset * 7);
  }, [date, mode, now, today, weekOffset]);
  const end = useMemo(() => (mode === 'day' ? start : addDays(start, 6)), [mode, start]);

  const { data, loading, error, reload } = useApi(
    `staff/shift-dashboard/?from=${start}&to=${end}&role=${role}&date=${date}`,
    { poll: 60000 },
  );

  const shifts = asList(data?.shifts);
  const summary = data?.summary || { total: 0, working: 0, upcoming: 0, hours: 0 };
  const roleOptions = useMemo(() => {
    if (Array.isArray(data?.roles) && data.roles.length) return data.roles.filter((item) => item.role !== 'owner');
    return ROLE_ORDER.map((item) => ({ role: item, label: ROLE_LABEL[item], count: null }));
  }, [data]);

  const fallbackDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => ({ date: addDays(start, index), label: dateLabel(addDays(start, index)), count: 0 })),
    [start],
  );
  const dayOptions = useMemo(() => (Array.isArray(data?.days) && data.days.length ? data.days : fallbackDays), [data, fallbackDays]);
  const dayTotal = useMemo(() => dayOptions.reduce((sum, item) => sum + (Number(item.count) || 0), 0), [dayOptions]);

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setDate(nextMode === 'day' ? today : 'all');
  };

  const changeWeek = (value) => {
    setWeekOffset(Number(value));
    setDate('all');
  };

  const dayText = date === 'all' ? 'All days' : (dayOptions.find((item) => item.date === date)?.label || dateLabel(date));
  const rangeText = mode === 'day'
    ? dateLabel(start)
    : `${dateLabel(start)} – ${dateLabel(end)}`;
  const emptyText = date !== 'all'
    ? `No shifts on ${dayText}.`
    : mode === 'day'
      ? 'No shifts planned for this day.'
      : role === 'all'
        ? 'No shifts planned for this week.'
        : `No ${(ROLE_LABEL[role] || role).toLowerCase()} shifts planned for this week.`;

  return (
    <div className="manager-dashboard shift-dashboard">
      <div className="manager-head">
        <div>
          <span className="manager-eyebrow">Staff schedule</span>
          <h2>Shift Dashboard</h2>
          <p className="manager-sub">Plan daily duties, see who is working now and keep every shift on track.</p>
        </div>
        <button type="button" className="manager-refresh" onClick={reload} disabled={loading} aria-label="Reload shifts">
          <RefreshCw size={15} strokeWidth={2} className={loading ? 'is-spinning' : ''} />
          Refresh
        </button>
      </div>

      <section className="shift-filter-card" aria-label="Shift filters">
        <div className="shift-filter-top">
          <div className="shift-mode" aria-label="Schedule view">
            <button type="button" className={mode === 'day' ? 'active' : ''} aria-pressed={mode === 'day'} onClick={() => changeMode('day')}>
              <CalendarDays size={16} />Day
            </button>
            <button type="button" className={mode === 'week' ? 'active' : ''} aria-pressed={mode === 'week'} onClick={() => changeMode('week')}>
              <CalendarRange size={16} />Week
            </button>
          </div>

          {mode === 'day' ? (
            <label className="filter-field shift-date-field">
              <span>Select day</span>
              <input type="date" value={date || today} onChange={(event) => setDate(event.target.value || today)} aria-label="Choose day" />
            </label>
          ) : (
            <label className="filter-field">
              <span>Week</span>
              <select value={weekOffset} onChange={(event) => changeWeek(event.target.value)} aria-label="Choose week">
                <option value={0}>This week</option>
                <option value={1}>Next week</option>
              </select>
            </label>
          )}

          <label className="filter-field shift-role-field">
            <span>Role</span>
            <select value={role} onChange={(event) => setRole(event.target.value)} aria-label="Filter by role">
              <option value="all">All roles</option>
              {roleOptions.map((item) => (
                <option key={item.role} value={item.role}>
                  {item.label || ROLE_LABEL[item.role] || item.role}
                  {item.count !== null && item.count !== undefined ? ` (${item.count})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        {mode === 'day' ? (
          <div className="shift-quick-days">
            <span>Quick select</span>
            <button type="button" className={date === today ? 'active' : ''} onClick={() => setDate(today)}>Today</button>
            <button type="button" className={date === addDays(today, 1) ? 'active' : ''} onClick={() => setDate(addDays(today, 1))}>Tomorrow</button>
          </div>
        ) : (
          <label className="filter-field shift-week-day">
            <span>Day in this week</span>
            <select value={date} onChange={(event) => setDate(event.target.value)} aria-label="Choose day in selected week">
              <option value="all">All days ({dayTotal})</option>
              {dayOptions.map((item) => (
                <option key={item.date} value={item.date}>{item.label} ({item.count})</option>
              ))}
            </select>
          </label>
        )}
      </section>

      <div className="shift-range-row">
        <p className="manager-range"><CalendarDays size={14} />{rangeText}<span>·</span>{summary.total || 0} shift{summary.total === 1 ? '' : 's'}<span>·</span>{summary.hours || 0} h</p>
        {date !== 'all' && mode === 'week' && <button type="button" onClick={() => setDate('all')}>Show full week</button>}
      </div>

      <div className="shift-summary">
        <div className="shift-sum">
          <span className="shift-sum-icon violet"><UsersRound size={19} /></span>
          <div><span>Shifts</span><b>{summary.total || 0}</b></div>
        </div>
        <div className="shift-sum">
          <span className="shift-sum-icon green"><Clock3 size={19} /></span>
          <div><span>Working now</span><b>{summary.working || 0}</b></div>
        </div>
        <div className="shift-sum">
          <span className="shift-sum-icon amber"><CalendarRange size={19} /></span>
          <div><span>Upcoming</span><b>{summary.upcoming || 0}</b></div>
        </div>
        <div className="shift-sum">
          <span className="shift-sum-icon blue"><Timer size={19} /></span>
          <div><span>Total hours</span><b>{summary.hours || 0}</b></div>
        </div>
      </div>

      {error && shifts.length === 0 ? (
        <p className="manager-state error">{error}</p>
      ) : loading && shifts.length === 0 ? (
        <p className="manager-state">Loading shifts...</p>
      ) : shifts.length === 0 ? (
        <p className="manager-state">{emptyText}</p>
      ) : (
        <div className="shift-grid">
          {shifts.map((shift) => {
            const tone = STATUS_TONE[shift.status] || 'upcoming';
            const period = shift.period || 'morning';
            return (
              <article key={shift.id} className={`shift-card role-${roleKey(shift.role)}`}>
                <div className="shift-card-head">
                  <span className="shift-avatar" aria-hidden="true">{initials(shift.user)}</span>
                  <div className="shift-who">
                    <h3>{shift.user || 'Staff'}</h3>
                    <span className="shift-role">{ROLE_LABEL[shift.role] || shift.role || 'Staff'}</span>
                  </div>
                  <span className={`active-status ${tone}`}>{shift.statusLabel}</span>
                </div>

                <div className="shift-when">
                  <span className="shift-date">{dateLabel(shift.date)}</span>
                  <span className={`shift-period period-${period}`}>{shift.periodLabel || 'Shift'}</span>
                </div>

                <div className="shift-time">
                  <b>{timeLabel(shift.start)}</b>
                  <span className="shift-dash">→</span>
                  <b>{timeLabel(shift.end)}{shift.overnight ? ' +1' : ''}</b>
                  <span className="shift-dur">{Math.floor((shift.minutes || 0) / 60)}h{(shift.minutes || 0) % 60 ? ` ${(shift.minutes || 0) % 60}m` : ''}</span>
                </div>

                {shift.note && <p className="shift-note">{shift.note}</p>}

                {(shift.clockedIn && shift.clockIn) || shift.lateMinutes > 0 || shift.clockOut ? (
                  <div className="shift-meta">
                    {shift.clockedIn && shift.clockIn && <span className="shift-pill in">In {clock(shift.clockIn)}</span>}
                    {shift.lateMinutes > 0 && <span className="shift-pill late">Late {durationLabel(shift.lateMinutes)}</span>}
                    {shift.clockOut && <span className="shift-pill out">Out {clock(shift.clockOut)}</span>}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
