// frontend/src/pages/manager/Tasks.jsx
import { useEffect, useState } from 'react';
import {
  CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList,
  Plus, Trash2, UserRound,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import './Tasks.css';

const asList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayIso = () => iso(new Date());
const addDays = (value, delta) => {
  const d = new Date(`${value}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return iso(d);
};
const prettyDay = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const nameOf = (p) => p?.first_name || p?.username || '';
const initials = (name) => (String(name || '').trim().charAt(0) || '?').toUpperCase();
const TONES = ['violet', 'blue', 'green', 'amber', 'rose', 'teal'];
const toneOf = (id) => TONES[Number(String(id).replace(/\D/g, '') || 0) % TONES.length];

export default function Tasks() {
  const [date, setDate] = useState(todayIso());
  const [who, setWho] = useState('all');
  const [form, setForm] = useState({ title: '', assigneeId: '', priority: 'normal', notes: '', date: todayIso() });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const tasks = useApi(`staff/tasks/?date=${date}`, { poll: 15000 });
  const team = useApi('users/');

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 3200);
    return () => clearTimeout(t);
  }, [notice]);

  const people = asList(team.data).filter((p) => p.is_active !== false);
  const list = asList(tasks.data).filter((t) => who === 'all' || String(t.assigneeId) === String(who));
  const todo = list.filter((t) => !t.done);
  const done = list.filter((t) => t.done);
  const high = todo.filter((t) => t.priority === 'high').length;
  const pct = list.length ? Math.round((done.length / list.length) * 100) : 0;

  const assign = async (e) => {
    e.preventDefault();
    setErrs({});
    const title = form.title.trim();
    if (title.length < 3) { setErrs({ title: 'Task title must be at least 3 characters.' }); return; }
    if (!form.assigneeId) { setErrs({ assigneeId: 'Choose who should do this.' }); return; }

    const target = people.find((p) => String(p.id) === String(form.assigneeId));
    setBusy(true);
    const r = await api('staff/tasks/', {
      method: 'POST',
      body: { title, assigneeId: form.assigneeId, priority: form.priority, notes: form.notes.trim(), date: form.date },
    });
    setBusy(false);
    if (!r.ok) {
      setErrs({ ...fieldErrors(r.data), _: r.data?.detail || errorMessage(r.data) });
      return;
    }
    setForm({ title: '', assigneeId: '', priority: 'normal', notes: '', date: form.date });
    setNotice(target ? `Task assigned to ${nameOf(target)}` : 'Task assigned');
    if (form.date === date) tasks.reload();
    else setDate(form.date);
  };

  const toggle = async (t) => {
    setBusy(true);
    const r = await api(`staff/tasks/${t.id}/`, { method: 'PATCH', body: { done: !t.done } });
    setBusy(false);
    if (!r.ok) { setNotice(errorMessage(r.data)); return; }
    tasks.reload();
  };

  const remove = async (t) => {
    if (!window.confirm(`Delete task "${t.title}"?`)) return;
    const r = await api(`staff/tasks/${t.id}/`, { method: 'DELETE' });
    if (!r.ok) { setNotice(errorMessage(r.data)); return; }
    setNotice('Task deleted');
    tasks.reload();
  };

  return (
    <div className="at-page">
      <header className="at-head">
        <div>
          <span className="at-kicker">Manager · Team Ops</span>
          <h1>Assign Tasks</h1>
          <p>Hand out today's jobs, set the priority and track what gets finished.</p>
        </div>
        <div className="at-datenav" role="group" aria-label="Task date">
          <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={16} /></button>
          <span><CalendarDays size={15} />{prettyDay(date)}{date === todayIso() ? ' · Today' : ''}</span>
          <button type="button" onClick={() => setDate(addDays(date, 1))} aria-label="Next day"><ChevronRight size={16} /></button>
        </div>
      </header>

      {notice && <div className="at-toast" role="status">{notice}</div>}

      <section className="at-stats">
        <article className="at-stat">
          <i><ClipboardList size={19} /></i>
          <div><small>Assigned</small><b>{tasks.data ? list.length : '–'}</b></div>
        </article>
        <article className="at-stat amber">
          <i><Check size={19} /></i>
          <div><small>To do</small><b>{tasks.data ? todo.length : '–'}</b></div>
        </article>
        <article className="at-stat green">
          <i><CheckCircle2 size={19} /></i>
          <div><small>Done</small><b>{tasks.data ? done.length : '–'}</b></div>
        </article>
        <article className="at-stat red">
          <i><Plus size={19} /></i>
          <div><small>High priority</small><b>{tasks.data ? high : '–'}</b></div>
        </article>
      </section>

      <div className="at-cols">
        <section className="at-board">
          <div className="at-board-head">
            <div>
              <h2>Task board</h2>
              <span>{list.length} tasks · {pct}% complete</span>
            </div>
            <label className="at-filter">
              <UserRound size={14} />
              <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by staff">
                <option value="all">All staff</option>
                {people.map((p) => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
              </select>
            </label>
          </div>

          <div className="at-progress"><i style={{ width: `${pct}%` }} /></div>

          {tasks.loading && !tasks.data ? (
            <div className="at-state">Loading tasks...</div>
          ) : tasks.error ? (
            <div className="at-state">{tasks.error}</div>
          ) : list.length === 0 ? (
            <div className="at-state">No tasks for this day yet. Assign one from the form.</div>
          ) : (
            <div className="at-lanes">
              <div className="at-lane">
                <div className="at-lane-head"><span>To do</span><b>{todo.length}</b></div>
                {todo.map((t) => (
                  <TaskCard key={t.id} t={t} busy={busy} onToggle={toggle} onDelete={remove} />
                ))}
                {todo.length === 0 && <p className="at-lane-empty">Everything is done</p>}
              </div>

              <div className="at-lane done">
                <div className="at-lane-head"><span>Done</span><b>{done.length}</b></div>
                {done.map((t) => (
                  <TaskCard key={t.id} t={t} busy={busy} onToggle={toggle} onDelete={remove} />
                ))}
                {done.length === 0 && <p className="at-lane-empty">Nothing completed yet</p>}
              </div>
            </div>
          )}
        </section>

        <aside className="at-rail">
          <section className="at-card accent">
            <div className="at-card-head"><h3>Assign a task</h3><Plus size={16} /></div>
            <form onSubmit={assign} className="at-form">
              <label htmlFor="at-title">Task</label>
              <input
                id="at-title"
                value={form.title}
                maxLength={120}
                placeholder="e.g. Deep clean the coffee machine"
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
              {errs.title && <span className="at-err">{errs.title}</span>}

              <label htmlFor="at-who">Assign to</label>
              <select id="at-who" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
                <option value="">Choose a person</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{nameOf(p)} · {p.role}</option>
                ))}
              </select>
              {errs.assigneeId && <span className="at-err">{errs.assigneeId}</span>}

              <div className="at-form-2">
                <div>
                  <label htmlFor="at-prio">Priority</label>
                  <select id="at-prio" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="at-date">For date</label>
                  <input id="at-date" type="date" min={todayIso()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </div>
              </div>

              <label htmlFor="at-notes">Note (optional)</label>
              <textarea
                id="at-notes"
                rows={2}
                maxLength={200}
                value={form.notes}
                placeholder="Anything they should know"
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />

              {errs._ && <div className="at-alert">{errs._}</div>}
              <button type="submit" className="at-submit" disabled={busy}>{busy ? 'Assigning...' : 'Assign task'}</button>
            </form>
          </section>

          <section className="at-card">
            <div className="at-card-head"><h3>This day at a glance</h3><ClipboardList size={16} /></div>
            <div className="at-mini">
              <div><span>Assigned</span><b>{list.length}</b></div>
              <div><span>Done</span><b>{done.length}</b></div>
              <div><span>High</span><b>{high}</b></div>
            </div>
            <div className="at-progress slim"><i style={{ width: `${pct}%` }} /></div>
            <p className="at-hint"><CheckCircle2 size={13} /> Assigning a task sends a notification to that staff member straight away.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function TaskCard({ t, busy, onToggle, onDelete }) {
  const prio = t.priority || 'normal';
  return (
    <article className={`at-task ${t.done ? 'is-done' : ''}`}>
      <span className={`at-task-dot ${prio}`} aria-hidden="true" />
      <div className="at-task-main">
        <b>{t.title}</b>
        {t.notes && <small>{t.notes}</small>}
        <div className="at-task-meta">
          <span className={`at-person ${toneOf(t.assigneeId)}`}>
            <i>{initials(t.assignee)}</i>{t.assignee || 'Unassigned'}
          </span>
          <span className="at-chip">{prio}</span>
          <span className="at-chip ghost">{t.daily ? 'Daily' : `By ${t.by || 'manager'}`}</span>
        </div>
      </div>
      <div className="at-task-acts">
        <button
          type="button"
          className="at-icon-btn ok"
          disabled={busy}
          onClick={() => onToggle(t)}
          aria-label={t.done ? `Mark ${t.title} as to do` : `Mark ${t.title} as done`}
          title={t.done ? 'Undo' : 'Mark done'}
        >
          {t.done ? <CheckCircle2 size={16} /> : <Check size={16} />}
        </button>
        <button
          type="button"
          className="at-icon-btn bad"
          onClick={() => onDelete(t)}
          aria-label={`Delete ${t.title}`}
          title="Delete"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </article>
  );
}