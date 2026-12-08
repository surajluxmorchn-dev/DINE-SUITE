import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  Moon,
  Sun,
  Timer,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import './CashierShift.css';

const pad = (value) => String(value).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDate = (value) => new Date(`${value}T00:00:00`);
const addDays = (date, amount) => {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
};
const startOfWeek = (date) => addDays(date, -((date.getDay() + 6) % 7));
const timeLabel = (value) => {
  const [hour, minute] = String(value || '00:00').split(':').map(Number);
  return `${hour % 12 || 12}:${pad(minute)} ${hour >= 12 ? 'PM' : 'AM'}`;
};
const shiftMinutes = (shift) => {
  const [startHour, startMinute] = shift.start.split(':').map(Number);
  const [endHour, endMinute] = shift.end.split(':').map(Number);
  return ((endHour * 60 + endMinute) - (startHour * 60 + startMinute) + 1440) % 1440;
};
const shiftDuration = (shift) => {
  const minutes = shiftMinutes(shift);
  return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
};
const dateLabel = (value) => parseDate(value).toLocaleDateString('en-IN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const shortDate = (value) => parseDate(value).toLocaleDateString('en-IN', {
  day: '2-digit',
  month: 'short',
});

export default function CashierShift() {
  const today = iso(new Date());
  const [weekStart, setWeekStart] = useState(() => iso(startOfWeek(new Date())));
  const [selectedDate, setSelectedDate] = useState(today);
  const rangeEnd = iso(addDays(parseDate(weekStart), 27));
  const { data, loading, error } = useApi(`staff/shifts/?from=${weekStart}&to=${rangeEnd}`, { poll: 60000 });

  const shifts = useMemo(
    () => [...(data || [])].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`)),
    [data],
  );
  const upcoming = shifts.filter((shift) => shift.date >= today);
  const todayShifts = shifts.filter((shift) => shift.date === today);
  const weekEnd = iso(addDays(parseDate(weekStart), 6));
  const weekShifts = shifts.filter((shift) => shift.date >= weekStart && shift.date <= weekEnd);
  const selectedShifts = shifts.filter((shift) => shift.date === selectedDate);
  const nextShift = upcoming[0];
  const scheduledMinutes = upcoming.reduce((sum, shift) => sum + shiftMinutes(shift), 0);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(parseDate(weekStart), index));
  const weekLabel = `${parseDate(weekStart).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${parseDate(weekEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  const moveWeek = (amount) => {
    const nextStart = iso(addDays(parseDate(weekStart), amount * 7));
    setWeekStart(nextStart);
    setSelectedDate(nextStart);
  };

  const goToCurrentWeek = () => {
    const currentStart = iso(startOfWeek(new Date()));
    setWeekStart(currentStart);
    setSelectedDate(today);
  };

  const stats = [
    { icon: CalendarClock, label: 'Today’s shifts', value: todayShifts.length, note: todayShifts.length ? todayShifts.map((shift) => timeLabel(shift.start)).join(', ') : 'No shift today', tone: 'blue' },
    { icon: CalendarDays, label: 'This week', value: weekShifts.length, note: 'Scheduled shifts', tone: 'green' },
    { icon: ArrowRight, label: 'Upcoming', value: upcoming.length, note: 'Next 4 weeks', tone: 'gold' },
    { icon: Timer, label: 'Scheduled hours', value: `${Math.floor(scheduledMinutes / 60)}h ${pad(scheduledMinutes % 60)}m`, note: 'Next 4 weeks', tone: 'rose' },
  ];

  return (
    <div className="cs-page">
      <header className="cs-header">
        <div>
          <span className="cs-eyebrow">Cashier workspace</span>
          <h1>My shifts</h1>
          <p>View your weekly schedule, shift timings and upcoming work.</p>
        </div>
        <div className="cs-week-nav">
          <button type="button" onClick={() => moveWeek(-1)} aria-label="Previous week"><ChevronLeft size={17} /></button>
          <span>{weekLabel}</span>
          <button type="button" onClick={() => moveWeek(1)} aria-label="Next week"><ChevronRight size={17} /></button>
          <button type="button" className="cs-current-week" onClick={goToCurrentWeek}>This week</button>
        </div>
      </header>

      <section className="cs-stats" aria-label="Shift summary">
        {stats.map(({ icon: Icon, label, value, note, tone }) => (
          <article className={`cs-stat ${tone}`} key={label}>
            <span className="cs-stat-icon"><Icon size={20} /></span>
            <div><small>{label}</small><b>{value}</b><span>{note}</span></div>
          </article>
        ))}
      </section>

      {error && <div className="cs-alert" role="alert">{error}</div>}

      <section className="cs-card cs-week-card">
        <div className="cs-card-head">
          <div><span><CalendarDays size={19} /></span><h2>Weekly schedule</h2></div>
          <small>Select a day to view shift details</small>
        </div>

        {loading && !data ? (
          <div className="cs-state">Loading your schedule...</div>
        ) : (
          <div className="cs-week-strip">
            {weekDays.map((date) => {
              const value = iso(date);
              const dayShifts = shifts.filter((shift) => shift.date === value);
              const isToday = value === today;
              return (
                <button
                  type="button"
                  key={value}
                  className={`${selectedDate === value ? 'selected' : ''}${isToday ? ' today' : ''}${dayShifts.length ? ' has-shift' : ''}`}
                  onClick={() => setSelectedDate(value)}
                  aria-pressed={selectedDate === value}
                >
                  <span>{date.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                  <b>{date.getDate()}</b>
                  <small>{dayShifts.length ? `${dayShifts.length} shift${dayShifts.length > 1 ? 's' : ''}` : 'Off'}</small>
                  <i />
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="cs-main-grid">
        <section className="cs-card cs-day-card">
          <div className="cs-card-head">
            <div><span><Clock3 size={19} /></span><h2>{dateLabel(selectedDate)}</h2></div>
            {selectedDate === today && <span className="cs-today-badge">Today</span>}
          </div>

          {loading && !data ? (
            <div className="cs-state compact">Loading shifts...</div>
          ) : selectedShifts.length === 0 ? (
            <div className="cs-empty">
              <span><Coffee size={29} /></span>
              <b>No shift scheduled</b>
              <p>You are off on this day. Select another date to view your schedule.</p>
            </div>
          ) : (
            <div className="cs-shift-list">
              {selectedShifts.map((shift) => {
                const startHour = Number(shift.start.split(':')[0]);
                const PeriodIcon = startHour >= 6 && startHour < 12 ? Sun : startHour >= 12 && startHour < 18 ? Coffee : Moon;
                return (
                  <article className="cs-shift-row" key={shift.id}>
                    <div className="cs-shift-period"><PeriodIcon size={20} /><span>{startHour < 12 ? 'Morning' : startHour < 18 ? 'Afternoon' : 'Night'}</span></div>
                    <div className="cs-shift-time">
                      <b>{timeLabel(shift.start)} <i>→</i> {timeLabel(shift.end)}</b>
                      <span>{shiftDuration(shift)}{shift.overnight ? ' · Ends next day' : ''}</span>
                    </div>
                    <div className="cs-shift-date"><b>{shortDate(shift.date)}</b><span>Cashier</span></div>
                    {shift.note && <p className="cs-shift-note">{shift.note}</p>}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="cs-next-card">
          <span className="cs-next-icon"><CalendarClock size={24} /></span>
          <small>Next shift</small>
          {nextShift ? (
            <>
              <h2>{nextShift.date === today ? 'Today' : parseDate(nextShift.date).toLocaleDateString('en-IN', { weekday: 'long' })}</h2>
              <p>{shortDate(nextShift.date)} · {timeLabel(nextShift.start)} – {timeLabel(nextShift.end)}</p>
              <div><Clock3 size={16} /><span>{shiftDuration(nextShift)}{nextShift.overnight ? ' · Overnight' : ''}</span></div>
              {nextShift.note && <blockquote>{nextShift.note}</blockquote>}
            </>
          ) : (
            <>
              <h2>No upcoming shifts</h2>
              <p>Your schedule is clear for the next four weeks.</p>
            </>
          )}
          <footer>Shift timings are managed by your restaurant manager.</footer>
        </aside>
      </div>
    </div>
  );
}
