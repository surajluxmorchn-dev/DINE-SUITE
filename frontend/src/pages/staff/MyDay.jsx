import { useState } from 'react';
import { Badge, Card, Empty, PageHeader } from '../../components/ui.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage } from '../../services/api.js';
import { hhmm, hours, shortDate } from '../../utils/format.js';

/* Every working role: clock in / out, today's shift, my tasks, recent attendance */
export default function MyDay() {
  const { data, loading, reload } = useApi('staff/me/', { poll: 30000 });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (path, body) => {
    setBusy(true); setErr('');
    const r = await api(path, { method: path.includes('tasks') ? 'PATCH' : 'POST', body });
    setBusy(false);
    if (!r.ok) setErr(errorMessage(r.data));
    reload();
  };

  if (loading && !data) return <Empty text="Loading..." />;
  if (!data) return <div className="alert">Could not load your day</div>;

  const todayShifts = data.shifts.filter((s) => s.date === data.today);
  const upcoming = data.shifts.filter((s) => s.date !== data.today);
  const done = data.tasks.filter((t) => t.done).length;
  const pct = data.tasks.length ? Math.round((done / data.tasks.length) * 100) : 0;

  return (
    <>
      <PageHeader title="My Day" subtitle="Clock in, see your shift and finish your tasks" />
      <div className="grid-2">
        <div>
          <Card title="Attendance">
            <div className="ft-clock">
              {data.open
                ? <><Badge tone="green">Clocked in</Badge><div className="big">{hhmm(data.open.in)}</div><p className="muted">Working for {hours(data.open.hours)}{data.open.late ? ` · ${data.open.late} min late` : ''}</p></>
                : <><Badge>Not clocked in</Badge><p className="muted" style={{ marginTop: 10 }}>{todayShifts.length ? `Your shift today: ${todayShifts.map((s) => `${s.start}-${s.end}`).join(', ')}` : 'No shift planned today'}</p></>}
            </div>
            {err && <div className="alert" role="alert">{err}</div>}
            <button className="btn full" disabled={busy} onClick={() => act(data.open ? 'staff/clock-out/' : 'staff/clock-in/')}>{data.open ? 'Clock out' : 'Clock in'}</button>
          </Card>

          <Card title="Upcoming shifts">
            {todayShifts.length + upcoming.length === 0 ? <Empty text="No shifts planned this week" /> : (
              <div className="ft-list">{[...todayShifts, ...upcoming].map((s) => (
                <div key={s.id}><span>{s.date === data.today ? 'Today' : shortDate(s.date)}{s.note ? ` · ${s.note}` : ''}</span><b>{s.start} - {s.end}</b></div>))}</div>)}
          </Card>
        </div>

        <div>
          <Card title={`Today's tasks (${done}/${data.tasks.length})`}>
            {data.tasks.length === 0 ? <Empty text="No tasks today 🎉" /> : (
              <>
                <div className="track big"><div style={{ width: `${pct}%` }} /></div>
                {data.tasks.map((t) => (
                  <label key={t.id} className={`ft-task ft-pri-${t.priority} ${t.done ? 'done' : ''}`}>
                    <input type="checkbox" checked={t.done} onChange={(e) => act(`staff/tasks/${t.id}/`, { done: e.target.checked })} />
                    <span><b>{t.title}</b><small>{t.notes || (t.daily ? 'Daily checklist' : `From ${t.by}`)}</small></span>
                  </label>))}
              </>)}
          </Card>

          <Card title="Recent attendance">
            {data.history.length === 0 ? <Empty text="Nothing yet" /> : (
              <div className="ft-list">{data.history.slice(0, 7).map((a) => (
                <div key={a.id}><span>{shortDate(a.date)} · {hhmm(a.in)} - {a.out ? hhmm(a.out) : 'now'}{a.late ? ` · ${a.late} min late` : ''}</span><b>{hours(a.hours)}</b></div>))}</div>)}
          </Card>
        </div>
      </div>
    </>
  );
}
