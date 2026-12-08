// frontend/src/pages/staff/StaffAdmin.jsx
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import Modal from '../../components/Modal.jsx';
import { Field } from '../../components/forms.jsx';
import PasswordInput from '../../components/PasswordInput.jsx';
import { Badge, Empty } from '../../components/ui.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import { hhmm, shortDate } from '../../utils/format.js';
import { normalizeUsername, validateAccountFields } from '../../utils/validation.js';
import MonthlyAttendance from './MonthlyAttendance.jsx';
import './StaffAdmin.css';

/* ================= HELPERS ================= */

const STATE = {
  working: ['Working', 'green'],
  done: ['Done', 'gray'],
  late: ['Late', 'amber'],
  absent: ['Absent', 'red'],
  scheduled: ['Starts later', 'blue'],
  off: ['Off today', 'gray'],
};

const TABS = [
  ['today', 'Today', '⚡'],
  ['shifts', 'Shifts', '🗓️'],
  ['attendance', 'Attendance', '🕒'],
];

const AVATAR_TONES = [
  'linear-gradient(135deg, #176c4f, #2fa87e)',
  'linear-gradient(135deg, #c9821f, #eab04f)',
  'linear-gradient(135deg, #2f7d94, #57a9b9)',
  'linear-gradient(135deg, #b8543d, #e0866f)',
  'linear-gradient(135deg, #6f7d3a, #9fac5b)',
  'linear-gradient(135deg, #7c5476, #a97fa2)',
  'linear-gradient(135deg, #8a6a2f, #b8934f)',
  'linear-gradient(135deg, #41564a, #6f8677)',
];

const asList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

const personId = (p) => String(p?.id ?? '');

const shiftUserId = (s) => {
  const u = s?.userId ?? s?.user_id ?? s?.user;
  if (typeof u === 'object' && u !== null) return String(u.id ?? u.pk ?? '');
  return String(u ?? '');
};

const iso = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const addDays = (date, amount) => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + amount);
  return iso(d);
};

const mondayOf = (date) => {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};

/* India time (IST) 12-hour helpers — API still gets HH:MM 24h */
const pad2 = (n) => String(n).padStart(2, '0');

const timeParts = (value) => {
  const [rawH, rawM] = String(value || '09:00').split(':').map(Number);
  const h = Number.isFinite(rawH) ? Math.min(Math.max(rawH, 0), 23) : 9;
  const m = Number.isFinite(rawM) ? Math.min(Math.max(rawM, 0), 59) : 0;
  return { h, m };
};

const time24 = (h, m) => `${pad2(h)}:${pad2(m)}`;

const toMinutes = (value) => {
  const { h, m } = timeParts(value);
  return h * 60 + m;
};

const shiftSpan = (start, end) => (toMinutes(end) - toMinutes(start) + 1440) % 1440;

const timeLabel = (value) => {
  const { h, m } = timeParts(value);
  return `${h % 12 || 12}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'}`;
};

const minuteOptions = (m) => {
  const steps = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  return steps.includes(m) ? steps : [...steps, m].sort((a, b) => a - b);
};

const avatarTone = (index) => AVATAR_TONES[index % AVATAR_TONES.length];

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ================= ANIMATED BITS ================= */

function Ring({ value, delay = 0 }) {
  const size = 56;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c - (Math.min(100, Math.max(0, value)) / 100) * c;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="sa-ring" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth={stroke} />
      <circle
        className="sa-ring-bar"
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke="currentColor" strokeWidth={stroke} strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ '--len': c, '--off': off, animationDelay: `${delay}ms` }}
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" className="sa-ring-txt">
        {value}%
      </text>
    </svg>
  );
}

function CountUp({ value }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (reducedMotion()) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const start = from.current;
    const t0 = performance.now();
    const duration = 750;
    let raf;

    const tick = (t) => {
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(start + (value - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    from.current = value;
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{shown}</>;
}

function Avatar({ name, index = 0, small = false }) {
  return (
    <span className={`sa-avatar${small ? ' sm' : ''}`} style={{ background: avatarTone(index) }}>
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

/* ================= MAIN ================= */

export default function StaffAdmin() {
  const { user } = useAuth();
  const canScheduleManagerShifts = user?.role === 'owner';
  const [tab, setTab] = useState('today');
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(new Date());
  const [addOpen, setAddOpen] = useState(false);

  const team = useApi('users/');
  const people = asList(team.data).filter((u) => u.is_active !== false);
  const attendanceRoles = ['cashier', 'kitchen', 'manager', 'waiter'];
  const attendancePeople = people.filter((u) => attendanceRoles.includes(u.role));
  if (user?.role === 'manager' && !attendancePeople.some((u) => u.id === user.id)) {
    attendancePeople.push(user);
  }

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const weekday = now.toLocaleDateString('en-IN', { weekday: 'long' });
  const dayMonth = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
  const clock = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div className="sa-page staff-admin-page">
      <header className="sa-masthead">
        <div className="sa-masthead-copy sa-anim">
         
          <h1>Staff &amp; Shifts</h1>
          <p>See who is working, assign tasks, plan shifts and check attendance.</p>
        </div>

        <div className="sa-clock sa-anim" style={{ '--d': '120ms' }}>
          <span className="sa-clock-date">{weekday}, {dayMonth}</span>
          <span className="sa-clock-time">
            <i className="sa-live-dot" aria-hidden="true" />
            <span key={clock} className="sa-tick">{clock}</span>
          </span>
          <span className="sa-clock-note">Live service clock</span>
        </div>
      </header>

      {notice && (
        <div className="sa-toast" role="status">
          <span className="sa-toast-ico">✓</span>
          {notice}
        </div>
      )}

      <nav className="sa-tabs sa-anim" style={{ '--d': '200ms' }} aria-label="Staff sections">
        {TABS.map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            className={`sa-tab${tab === key ? ' active' : ''}`}
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            <span className="sa-tab-ico" aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
      </nav>

      <div className="sa-body" key={tab}>
        {tab === 'today' && <TodayTab onAddStaff={user?.role === 'owner' ? null : () => setAddOpen(true)} />}
        {tab === 'shifts' && (
          <ShiftsTab
            people={people}
            say={setNotice}
            canScheduleManagerShifts={canScheduleManagerShifts}
          />
        )}
        {tab === 'attendance' && <MonthlyAttendance people={attendancePeople} />}
      </div>

      {addOpen && (
        <AddStaffModal
          onClose={() => setAddOpen(false)}
         canCreateManager={user?.role === 'owner'}
         onCreated={(role) => {
            setAddOpen(false);
           setNotice(role === 'manager' ? 'Manager account created successfully' : 'Staff account created successfully');
            team.reload();
          }}
        />
      )}
    </div>
  );
}

/* ================= TODAY ================= */

function TodayTab({ onAddStaff }) {
  const { data, loading } = useApi('staff/today/', { poll: 20000 });

  if (loading && !data) {
    return (
      <>
        <div className="sa-board sa-board-skeleton" />
        <div className="sa-columns">
          <div className="sa-panel sa-skeleton" />
          <div className="sa-panel sa-skeleton" />
        </div>
      </>
    );
  }

  const rows = asList(data);
  const count = (state) => rows.filter((r) => r.state === state).length;
  const total = rows.length || 1;

  const stats = [
    { label: 'Working now', value: count('working'), pct: Math.round((count('working') / total) * 100), tone: 'green' },
    { label: 'Late', value: count('late'), pct: Math.round((count('late') / total) * 100), tone: 'amber' },
    { label: 'Absent', value: count('absent'), pct: Math.round((count('absent') / total) * 100), tone: 'red' },
    { label: 'Starts later', value: count('scheduled'), pct: Math.round((count('scheduled') / total) * 100), tone: 'blue' },
  ];

  const attention = rows.filter((r) => r.state === 'late' || r.state === 'absent');

  return (
    <>
      <section className="sa-board sa-anim">
        <span className="sa-board-aurora" aria-hidden="true" />
        <div className="sa-board-head">
          <span className="sa-board-kicker">Today's floor pulse</span>
        </div>

        <div className="sa-board-metrics">
          {stats.map((s, i) => (
            <div key={s.label} className={`sa-metric tone-${s.tone}`} style={{ '--d': `${i * 80}ms` }}>
              <Ring value={s.pct} delay={320 + i * 90} />
              <div className="sa-metric-info">
                <b><CountUp value={s.value} /></b>
                <span>{s.label}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="sa-columns">
        <section className="sa-panel sa-anim" style={{ '--d': '160ms' }}>
          <div className="sa-panel-head">
            <div>
              <h3>On the floor</h3>
              <span className="sa-sub">Who is on shift right now</span>
            </div>
            <div className="sa-panel-actions">
              <span className="sa-chip">{rows.length} staff</span>
              {onAddStaff && (
                <button type="button" className="sa-btn sa-btn-primary sm" onClick={onAddStaff}>
                  + Add Staff
                </button>
              )}
            </div>
          </div>

          {rows.length === 0 ? (
            <Empty text="No staff accounts yet" />
          ) : (
            <div className="sa-roster">
              <div className="sa-roster-head" aria-hidden="true">
                <span>Name</span>
                <span>Shift today</span>
                <span>Clocked in</span>
                <span>Status</span>
              </div>
              <ul>
                {rows.map((r, index) => {
                  const [status, tone] = STATE[r.state] || ['Unknown', 'gray'];
                  return (
                    <li key={r.userId ?? r.id ?? index} className="sa-person-row" style={{ '--d': `${160 + index * 45}ms` }}>
                      <div className="sa-person-main">
                        <Avatar name={r.name} index={index} />
                        <div className="sa-person-name">
                          <b>{r.name || 'Unknown'}</b>
                          <span>{r.role || '—'}</span>
                        </div>
                      </div>
                      <span className="sa-person-shift">{r.shift || '—'}</span>
                      <span className={`sa-person-in${r.in ? '' : ' dim'}${r.in && r.state === 'working' ? ' live' : ''}`}>
                        {r.in ? `${hhmm(r.in)}${r.lateMinutes ? ` · ${r.lateMinutes}m late` : ''}` : '—'}
                      </span>
                      <span className="sa-person-status">
                        {r.state === 'working' ? (
                          <span className="sa-live-badge"><Badge tone={tone}>{status}</Badge></span>
                        ) : (
                          <Badge tone={tone}>{status}</Badge>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <aside className="sa-rail">
          <section className="sa-panel sa-anim" style={{ '--d': '240ms' }}>
            <div className="sa-panel-head">
              <div>
                <h3>Service pulse</h3>
                <span className="sa-sub">Share of today's roster</span>
              </div>
            </div>
            <ul className="sa-pulse">
              {stats.map((s) => (
                <li key={s.label} className={`tone-${s.tone}`}>
                  <div className="sa-pulse-top">
                    <span>{s.label}</span>
                    <b>{s.value}</b>
                  </div>
                  <div className="sa-pulse-track">
                    <i style={{ width: `${Math.max(s.pct, 4)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="sa-panel sa-anim" style={{ '--d': '320ms' }}>
            <div className="sa-panel-head">
              <div>
                <h3>Needs attention</h3>
                <span className="sa-sub">Late or absent today</span>
              </div>
            </div>

            {attention.length === 0 ? (
              <Empty text="Everyone is on time" />
            ) : (
              <ul className="sa-attention">
                {attention.map((r, i) => {
                  const [status, tone] = STATE[r.state] || ['Unknown', 'gray'];
                  return (
                    <li key={r.userId ?? r.id ?? i}>
                      <Avatar name={r.name} index={i} small />
                      <div>
                        <b>{r.name}</b>
                        <span>{r.role}</span>
                      </div>
                      <Badge tone={tone}>{status}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

/* ================= SHIFTS ================= */

/* India time picker: 12-hour + AM/PM, stores HH:MM (24h) for the backend */
function AmPmTime({ value, onChange }) {
  const { h, m } = timeParts(value);
  const hour12 = h % 12 || 12;
  const meridiem = h >= 12 ? 'PM' : 'AM';

  const changeHour = (next) => {
    const nh = (Number(next) % 12) + (meridiem === 'PM' ? 12 : 0);
    onChange(time24(nh, m));
  };
  const changeMinute = (next) => onChange(time24(h, Number(next)));
  const changeMeridiem = (next) => {
    const nh = (hour12 % 12) + (next === 'PM' ? 12 : 0);
    onChange(time24(nh, m));
  };

  return (
    <div className="sa-time12">
      <select aria-label="Hour" value={hour12} onChange={(e) => changeHour(e.target.value)}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>{pad2(n)}</option>
        ))}
      </select>
      <span className="sa-time-sep" aria-hidden="true">:</span>
      <select aria-label="Minute" value={m} onChange={(e) => changeMinute(e.target.value)}>
        {minuteOptions(m).map((n) => (
          <option key={n} value={n}>{pad2(n)}</option>
        ))}
      </select>
      <div className="sa-mer" role="group" aria-label="AM or PM">
        {['AM', 'PM'].map((x) => (
          <button
            key={x}
            type="button"
            className={`sa-mer-btn${meridiem === x ? ' on' : ''}`}
            aria-pressed={meridiem === x}
            onClick={() => changeMeridiem(x)}
          >
            {x}
          </button>
        ))}
      </div>
    </div>
  );
}

function ShiftsTab({ people, say, canScheduleManagerShifts }) {
  const shiftPeople = people.filter((person) => person.role !== 'owner');
  const today = iso(new Date());
  const [start, setStart] = useState(mondayOf(new Date()));
  const shifts = useApi(`staff/shifts/?from=${start}&to=${addDays(start, 6)}`);
  const [form, setForm] = useState(null);
  const [errs, setErrs] = useState({});

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const list = asList(shifts.data);

  const saveShift = async (e) => {
    e.preventDefault();
    setErrs({});
    if (!form?.userId || !form.date || !form.start || !form.end) {
      setErrs({ _: 'Please fill in all required fields.' });
      return;
    }
    const span = shiftSpan(form.start, form.end);
    if (span === 0) {
      setErrs({ end: 'Start and end time cannot be the same.' });
      return;
    }
    if (span > 16 * 60) {
      setErrs({ end: 'A shift can be at most 16 hours long.' });
      return;
    }

    try {
      const r = await api('staff/shifts/', { method: 'POST', body: form });
      if (!r.ok) {
        setErrs({ ...fieldErrors(r.data), _: r.data?.detail || errorMessage(r.data) });
        return;
      }
      setForm(null);
      say('Shift added successfully');
      shifts.reload();
    } catch (error) {
      setErrs({ _: error.message || 'Failed to save shift.' });
    }
  };

  const removeShift = async (s) => {
    if (!window.confirm(`Remove ${s.user || 'staff member'}'s shift?`)) return;
    try {
      const r = await api(`staff/shifts/${s.id}/`, { method: 'DELETE' });
      if (!r.ok) { say(errorMessage(r.data)); return; }
      shifts.reload();
      say('Shift removed');
    } catch (error) {
      say(error.message || 'Unable to remove shift');
    }
  };

  const openForm = (userId = '', date = today) => {
    setErrs({});
    setForm({ userId, date: date < today ? today : date, start: '09:00', end: '17:00', note: '' });
  };

  return (
    <section className="sa-panel sa-anim">
      <div className="sa-panel-head">
        <div>
          <h3>Week of {shortDate(start)}</h3>
          <span className="sa-sub">Tap + inside a cell to add a shift</span>
        </div>
        <div className="sa-acts">
          <button type="button" className="sa-btn sa-btn-ghost sm" onClick={() => setStart(addDays(start, -7))}>← Prev</button>
          <button type="button" className="sa-btn sa-btn-ghost sm" onClick={() => setStart(mondayOf(new Date()))}>This week</button>
          <button type="button" className="sa-btn sa-btn-ghost sm" onClick={() => setStart(addDays(start, 7))}>Next →</button>
          <button type="button" className="sa-btn sa-btn-primary sm" onClick={() => openForm()}>+ Add shift</button>
        </div>
      </div>

      {!canScheduleManagerShifts && (
        <p className="sa-sub">Manager shifts can only be scheduled by the owner.</p>
      )}

      {shiftPeople.length === 0 ? (
        <Empty text="Create staff logins first (Team page)" />
      ) : (
        <div className="sa-week-scroll">
          <div className="sa-week" key={start}>
            <div className="h corner">Person</div>
            {days.map((d, i) => {
              const isToday = d === today;
              return (
                <div key={d} className={`h${isToday ? ' today' : ''}`} style={{ '--d': `${i * 45}ms` }}>
                  {isToday && <span className="sa-week-live">Today</span>}
                  {new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })} {shortDate(d)}
                </div>
              );
            })}
            {shiftPeople.map((p, i) => (
              <Row
                key={p.id}
                p={p}
                index={i}
                days={days}
                list={list}
                today={today}
                onAdd={openForm}
                onRemove={removeShift}
                canManageShift={canScheduleManagerShifts || p.role !== 'manager'}
              />
            ))}
          </div>
        </div>
      )}

      {form && (
        <Modal
          title="Add shift"
          subtitle="Choose a team member and set their shift hours."
          className="sa-shift-modal"
          onClose={() => setForm(null)}
          footer={
            <>
              <button type="button" className="sa-btn sa-btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button form="shift-form" type="submit" className="sa-btn sa-btn-primary">Save shift</button>
            </>
          }
        >
          <form id="shift-form" onSubmit={saveShift} className="sa-form">
            <Field label="Person" error={errs.userId}>
              <select value={form.userId} required onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Choose person</option>
                {shiftPeople
                  .filter((p) => canScheduleManagerShifts || p.role !== 'manager')
                  .map((p) => (
                  <option key={p.id} value={p.id}>{p.first_name || p.username} ({p.role})</option>
                  ))}
              </select>
            </Field>
            <Field label="Date" error={errs.date}>
              <input
                type="date"
                min={today}
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <div className="sa-form-grid">
              <Field label="Start" error={errs.start}>
                <AmPmTime value={form.start} onChange={(v) => setForm((f) => ({ ...f, start: v }))} />
              </Field>
              <Field label="End" error={errs.end}>
                <AmPmTime value={form.end} onChange={(v) => setForm((f) => ({ ...f, end: v }))} />
              </Field>
            </div>
            <p className="sa-time-hint">
              India time (IST) · night shift next morning-la mudiyum (7:00 PM → 6:00 AM)
            </p>
            <Field label="Note (optional)">
              <input value={form.note} maxLength={100} placeholder="Lunch rush"
                onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
            {errs._ && <div className="sa-alert">{errs._}</div>}
          </form>
        </Modal>
      )}
    </section>
  );
}

/* ================= SHIFT ROW ================= */

function Row({ p, index, days, list, today, onAdd, onRemove, canManageShift }) {
  return (
    <>
      <div className="who">
        <Avatar name={p.first_name || p.username} index={index} small />
        <div>
          {p.first_name || p.username}
          <div className="who-role">{p.role}</div>
        </div>
      </div>
      {days.map((d) => (
        <div key={d} className={`cell${d === today ? ' today' : ''}`}>
          {list
            .filter((s) => shiftUserId(s) === personId(p) && String(s.date || '').slice(0, 10) === d)
            .map((s) => {
              const overnight = s.end <= s.start;
              return (
                <span
                  key={s.id}
                  className="shift-chip"
                  title={`${timeLabel(s.start)} – ${timeLabel(s.end)}${overnight ? ' (next day)' : ''}${s.note ? ` · ${s.note}` : ''}`}
                >
                  <span className="shift-chip-time">
                    <b>{timeLabel(s.start)}</b>
                    <span>{timeLabel(s.end)}{overnight ? ' +1' : ''}</span>
                  </span>
                  {d >= today && canManageShift && (
                    <button
                      type="button"
                      className="shift-del"
                      onClick={() => onRemove(s)}
                      aria-label="Remove shift"
                      title="Remove shift"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </span>
              );
            })}
          {d >= today && canManageShift && (
            <button
              type="button"
              className="sa-add"
              onClick={() => onAdd(p.id, d)}
              aria-label={`Add shift for ${p.first_name || p.username}`}
            >
              +
            </button>
          )}
        </div>
      ))}
    </>
  );
}

/* ================= ADD STAFF ================= */

const STAFF_ROLES = [
  ['waiter', 'Waiter'],
  ['kitchen', 'Kitchen'],
  ['cashier', 'Cashier'],
];

function AddStaffModal({ onClose, onCreated, canCreateManager }) {
  const roleOptions = canCreateManager ? [...STAFF_ROLES, ['manager', 'Manager']] : STAFF_ROLES;
  const [form, setForm] = useState({
    first_name: '', username: '', email: '', phone: '', password: '', confirm_password: '', role: 'waiter',
  });
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);

  const setField = (key) => (e) => {
    const value = key === 'username'
      ? normalizeUsername(e.target.value)
      : key === 'phone'
        ? e.target.value.replace(/\D/g, '').slice(0, 10)
        : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrs((previous) => ({ ...previous, [key]: '', _: '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const { errors, normalized } = validateAccountFields(form);
    if (!roleOptions.some(([value]) => value === form.role)) errors.role = 'Please select a valid role.';
    setErrs(errors);
    if (Object.keys(errors).length) return;

    setSaving(true);
    const r = await api('users/', {
      method: 'POST',
      body: { ...normalized, role: form.role },
    });
    setSaving(false);

    if (!r.ok) {
      setErrs({ ...fieldErrors(r.data), _: r.data?.detail || errorMessage(r.data) });
      return;
    }

    onCreated(form.role);
  };

  return (
    <Modal
      title="Add New Staff"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="sa-btn sa-btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button form="staff-create-form" type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
            {saving ? 'Creating...' : `Create ${form.role === 'manager' ? 'Manager' : 'Staff'}`}
          </button>
        </>
      }
    >
      <form id="staff-create-form" className="sa-form sa-staff-form" onSubmit={submit} noValidate>
        <Field label="Full Name" error={errs.first_name}>
          <input
            value={form.first_name}
            placeholder="Enter full name"
            minLength={2}
            maxLength={50}
            autoComplete="name"
            required
            onChange={setField('first_name')}
          />
        </Field>

        <Field label="Username" error={errs.username} hint="3-30 characters: letters, numbers, . _ - only.">
          <input
            value={form.username}
            placeholder="Example: bala_123"
            minLength={3}
            maxLength={30}
            pattern="[A-Za-z0-9._-]{3,30}"
            title="Use 3-30 characters: letters, numbers, dots, underscores and hyphens only."
            autoComplete="username"
            required
            onChange={setField('username')}
          />
        </Field>

        <Field label="Email" error={errs.email}>
          <input
            type="email"
            value={form.email}
            placeholder="Enter email address"
            maxLength={120}
            autoComplete="email"
            required
            onChange={setField('email')}
          />
        </Field>

        <Field label="Phone Number" error={errs.phone}>
          <input
            type="tel"
            inputMode="numeric"
            value={form.phone}
            placeholder="Enter 10-digit mobile number"
            maxLength={10}
            autoComplete="tel-national"
            required
            onChange={setField('phone')}
          />
        </Field>

        <Field label="Password" error={errs.password} hint="8-64 characters; use uppercase, lowercase, a number and a symbol. Avoid username-based or common passwords.">
          <PasswordInput
            value={form.password}
            placeholder="Enter password"
            minLength={8}
            maxLength={64}
            autoComplete="new-password"
            required
            onChange={setField('password')}
          />
        </Field>

        <Field label="Confirm Password" error={errs.confirm_password}>
          <PasswordInput
            value={form.confirm_password}
            placeholder="Confirm password"
            maxLength={64}
            autoComplete="new-password"
            required
            onChange={setField('confirm_password')}
          />
        </Field>

        <Field label="Role" error={errs.role}>
          <select value={form.role} onChange={setField('role')}>
            {roleOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>

        {errs._ && <div className="sa-alert">{errs._}</div>}
      </form>
    </Modal>
  );
}