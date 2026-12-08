// frontend/src/pages/staff/MonthlyAttendance.jsx
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Empty } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage } from '../../services/api.js';
import { hours, time12 } from '../../utils/format.js';
import './MonthlyAttendance.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MARKS = {
  P: { label: 'P', cls: 'p', name: 'Present' },
  HD: { label: 'HD', cls: 'hd', name: 'Half Day' },
  CL: { label: 'CL', cls: 'cl', name: 'Casual Leave' },
  A: { label: 'A', cls: 'absent', name: 'Absent' },
  H: { label: 'H', cls: 'h', name: 'Holiday' },
  WO: { label: 'WO', cls: 'wo', name: 'Weekly off' },
  WORKING: { label: 'P', cls: 'p', name: 'Present' },
  PENDING: { label: 'Wait', cls: 'pending', name: 'Leave approval pending' },
};

const firstOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthName = (d) => d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

const dayLabel = (day) => new Date(`${day.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });

const dayInfo = (day) => {
  const label = dayLabel(day);
  if (day.beforeJoin) return `${label} · Before joining`;
  if (['P', 'HD', 'WORKING'].includes(day.status)) {
    const span = day.open ? `${time12(day.in)} – now` : `${time12(day.in)} – ${time12(day.out)}`;
    return `${label} · ${MARKS[day.status].name} · ${span} · ${hours(day.hours)}`;
  }
  if (['CL', 'A', 'PENDING'].includes(day.status)) {
    return `${label} · ${MARKS[day.status].name}`;
  }
  if (day.holiday) return `${label} · ${day.holiday}`;
  if (day.future) return `${label} · Upcoming`;
  return `${label} · ${MARKS[day.status]?.name || 'No record'}`;
};

export default function MonthlyAttendance({ people = [], self = false }) {
  const { user: currentUser } = useAuth();
  const [month, setMonth] = useState(() => firstOfMonth());
  const [picked, setPicked] = useState('');
  const [leaveForm, setLeaveForm] = useState({ startDate: '', endDate: '', reason: '' });
  const [leaveMessage, setLeaveMessage] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [reviewing, setReviewing] = useState(null);

  const person = people.find((p) => String(p.id) === picked) || people[0] || null;
  const who = person ? String(person.id) : '';
  const attendance = useApi(
    self
      ? `staff/attendance/summary/?month=${monthKey(month)}`
      : who
        ? `staff/attendance/summary/?user=${who}&month=${monthKey(month)}`
        : null,
    { poll: 60000 },
  );
  const leaveRequestsApi = useApi(
    self ? `staff/leave-requests/?month=${monthKey(month)}` : 'staff/leave-requests/?status=pending',
    { poll: 60000 },
  );
  const { data, loading } = attendance;

  const counts = data?.counts || { P: 0, HD: 0, CL: 0, A: 0, H: 0, WO: 0 };
  const days = data?.days || [];
  const lead = data?.lead ?? 0;
  const leaveRequests = Array.isArray(leaveRequestsApi.data) ? leaveRequestsApi.data : [];

  const current = firstOfMonth();
  const onLatest = month.getFullYear() === current.getFullYear() && month.getMonth() === current.getMonth();
  const joinMonth = data?.joinDate ? firstOfMonth(new Date(`${data.joinDate}T00:00:00`)) : null;
  const onEarliest = joinMonth && month <= joinMonth;
  const shiftMonth = (delta) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));

  const submitLeaveRequest = async (event) => {
    event.preventDefault();
    setLeaveMessage('');
    if (!leaveForm.startDate || !leaveForm.endDate || leaveForm.endDate < leaveForm.startDate) {
      setLeaveMessage('Choose a valid start and end date.');
      return;
    }
    setLeaveBusy(true);
    const result = await api('staff/leave-requests/', { method: 'POST', body: leaveForm });
    setLeaveBusy(false);
    if (!result.ok) {
      setLeaveMessage(errorMessage(result.data));
      return;
    }
    setLeaveForm({ startDate: '', endDate: '', reason: '' });
    setLeaveMessage('Leave request submitted for approval.');
    await Promise.all([leaveRequestsApi.reload(), attendance.reload()]);
  };

  const reviewLeaveRequest = async (request, status) => {
    setReviewing(request.id);
    setLeaveMessage('');
    const result = await api(`staff/leave-requests/${request.id}/`, { method: 'PATCH', body: { status } });
    setReviewing(null);
    if (!result.ok) {
      setLeaveMessage(errorMessage(result.data));
      return;
    }
    setLeaveMessage(`Leave request ${status}.`);
    await Promise.all([leaveRequestsApi.reload(), attendance.reload()]);
  };

  if (!self && !people.length) {
    return <section className="ma-panel"><Empty text="No staff accounts yet" /></section>;
  }

  return (
    <section className="ma-panel sa-anim">
      <header className="ma-head">
        <h3>{self ? 'Attendance' : 'Monthly Attendance'}</h3>

        <div className="ma-tools">
          {!self && (
            <select className="ma-who" value={who} onChange={(e) => setPicked(e.target.value)} aria-label="Staff member">
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.first_name || p.username}</option>
              ))}
            </select>
          )}

          <div className="ma-nav">
            <button type="button" className="ma-nav-btn" onClick={() => shiftMonth(-1)} disabled={onEarliest} aria-label="Previous month">
              <ChevronLeft size={18} strokeWidth={2.4} />
            </button>
            <span className="ma-month">{monthName(month)}</span>
            <button type="button" className="ma-nav-btn" onClick={() => shiftMonth(1)} disabled={onLatest} aria-label="Next month">
              <ChevronRight size={18} strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </header>

      <div className="ma-stats">
        {[
          ['P', 'Present'],
          ['HD', 'Half Day'],
          ['CL', 'Casual Leave'],
          ['A', 'Absent'],
          ['H', 'Holiday'],
          ['WO', 'Weekly Off'],
        ].map(([key, label]) => (
          <div key={key} className={`ma-stat ${MARKS[key].cls}`}>
            <small>{label}</small>
            <span className="ma-stat-val">{counts[key] || 0}</span>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="ma-loading">Loading attendance...</div>
      ) : (
        <>
          <div className="ma-week">
            {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
          </div>

          <div className="ma-grid">
            {Array.from({ length: lead }).map((_, i) => (
              <span className="ma-cell is-blank" key={`blank-${i}`} aria-hidden="true" />
            ))}

            {days.map((day) => (
              <div
                key={day.date}
                className={[
                  'ma-cell',
                  day.status ? `is-${MARKS[day.status]?.cls || 'open'}` : 'is-open',
                  day.future ? 'is-future' : '',
                  day.today ? 'is-today' : '',
                  day.beforeJoin ? 'is-before-join' : '',
                  day.open ? 'is-live-checkin' : '',
                ].filter(Boolean).join(' ')}
                title={dayInfo(day)}
              >
                <span className="ma-day">{day.day}</span>
                {day.status && (!day.future || ['CL', 'A', 'PENDING'].includes(day.status)) && (
                  <b className="ma-mark">{MARKS[day.status]?.label}</b>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <section className="ma-leave-section" aria-label={self ? 'Leave requests' : 'Leave approvals'}>
        {self ? (
          <>
            <div className="ma-leave-heading">
              <div><h4>Request leave</h4><p>Casual leave is counted only after Manager/Owner approval.</p></div>
            </div>
            <form className="ma-leave-form" onSubmit={submitLeaveRequest}>
              <label>From<input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm((form) => ({ ...form, startDate: e.target.value }))} required /></label>
              <label>To<input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm((form) => ({ ...form, endDate: e.target.value }))} required /></label>
              <label className="ma-leave-reason">Reason (optional)<input maxLength={250} value={leaveForm.reason} onChange={(e) => setLeaveForm((form) => ({ ...form, reason: e.target.value }))} /></label>
              <button type="submit" className="ma-leave-submit" disabled={leaveBusy}>{leaveBusy ? 'Submitting...' : 'Submit request'}</button>
            </form>
            {leaveMessage && <p className="ma-leave-message" role="status">{leaveMessage}</p>}
            {leaveRequestsApi.error && <p className="ma-leave-error" role="alert">{leaveRequestsApi.error}</p>}
            <div className="ma-leave-list">
              <h5>Requests for this month</h5>
              {leaveRequestsApi.error ? null : leaveRequestsApi.loading ? <p className="ma-leave-empty">Loading requests...</p> : leaveRequests.length === 0 ? (
                <p className="ma-leave-empty">No leave requests for this month.</p>
              ) : leaveRequests.map((request) => (
                <article className="ma-leave-item" key={request.id}>
                  <div><b>{request.startDate} – {request.endDate}</b>{request.reason && <small>{request.reason}</small>}</div>
                  <span className={`ma-leave-status ${request.status}`}>{request.status}</span>
                  {request.reviewNote && <small className="ma-review-note">{request.reviewNote}</small>}
                </article>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="ma-leave-heading">
              <div><h4>Leave approvals</h4><p>Approve requests to apply the monthly CL allowance.</p></div>
              <span className="ma-request-count">{leaveRequests.length} pending</span>
            </div>
            {leaveMessage && <p className="ma-leave-message" role="status">{leaveMessage}</p>}
            {leaveRequestsApi.error && <p className="ma-leave-error" role="alert">{leaveRequestsApi.error}</p>}
            {leaveRequestsApi.error ? null : leaveRequestsApi.loading ? <p className="ma-leave-empty">Loading requests...</p> : leaveRequests.length === 0 ? (
              <p className="ma-leave-empty">No pending leave requests.</p>
            ) : (
              <div className="ma-approval-list">
                {leaveRequests.map((request) => (
                  <article className="ma-leave-item ma-approval-item" key={request.id}>
                    <div className="ma-approval-copy">
                      <b>{request.user} <small>{request.role}</small></b>
                      <span>{request.startDate} – {request.endDate}</span>
                      {request.reason && <small>{request.reason}</small>}
                    </div>
                    {request.userId === currentUser?.id ? (
                      <span className="ma-review-wait">Needs another approver</span>
                    ) : (
                      <div className="ma-approval-actions">
                        <button type="button" className="ma-approve" disabled={reviewing === request.id} onClick={() => reviewLeaveRequest(request, 'approved')}>
                          {reviewing === request.id ? 'Saving...' : 'Approve'}
                        </button>
                        <button type="button" className="ma-reject" disabled={reviewing === request.id} onClick={() => reviewLeaveRequest(request, 'rejected')}>
                          Reject
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </section>
  );
}