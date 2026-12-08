import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, CheckCircle2, ChevronRight, CircleCheck, Clock3, Filter, Inbox,
  Loader2, MessageSquareWarning, RefreshCw, Search, ShieldCheck, Sparkles, X,
} from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { api, errorMessage } from '../services/api.js';
import { dateTime } from '../utils/format.js';
import './ComplaintInbox.css';

const STATUS = [
  ['all', 'All'],
  ['open', 'Open'],
  ['in_progress', 'In progress'],
  ['resolved', 'Resolved'],
  ['closed', 'Closed'],
];

const LABEL = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const CATEGORY = {
  service: 'Service',
  staff: 'Staff',
  food: 'Food & quality',
  billing: 'Billing',
  cleanliness: 'Cleanliness',
  facilities: 'Facilities',
  other: 'Other',
};

const titleCase = (value) => value
  ? String(value).replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
  : '—';

export default function ComplaintInbox({ canManage = true }) {
  const { data, loading, error, reload } = useApi('complaints/', { poll: 30000 });
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('open');
  const [resolution, setResolution] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const complaints = Array.isArray(data) ? data : [];
  const counts = {
    all: complaints.length,
    open: complaints.filter((item) => item.status === 'open').length,
    in_progress: complaints.filter((item) => item.status === 'in_progress').length,
    resolved: complaints.filter((item) => item.status === 'resolved').length,
    closed: complaints.filter((item) => item.status === 'closed').length,
  };
  const urgentCount = complaints.filter((item) =>
    item.priority === 'urgent' && ['open', 'in_progress'].includes(item.status)
  ).length;

  useEffect(() => {
    if (!selected) return;
    const latest = complaints.find((item) => item.id === selected.id);
    if (!latest || latest.updatedAt === selected.updatedAt) return;
    setSelected(latest);
    setStatus(latest.status);
    setResolution(latest.resolution || '');
  }, [complaints, selected]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return complaints.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (!q) return true;
      return [item.code, item.title, item.description, item.submitter?.name, CATEGORY[item.category]]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [complaints, filter, query]);

  const openComplaint = (item) => {
    setSelected(item);
    setStatus(item.status);
    setResolution(item.resolution || '');
    setSaveError('');
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    setSaveError('');
    const response = await api(`complaints/${selected.id}/`, {
      method: 'PATCH',
      body: { status, resolution },
    });
    setSaving(false);
    if (!response.ok) {
      setSaveError(errorMessage(response.data));
      return;
    }
    setSelected(response.data);
    setStatus(response.data.status);
    setResolution(response.data.resolution || '');
    await reload();
  };

  return (
    <section className="complaint-inbox" aria-label="Owner complaint inbox">
      <header className="complaint-inbox-hero">
        <div className="complaint-inbox-hero-copy">
          <span className="complaint-inbox-kicker">
            <ShieldCheck size={14} />{canManage ? 'Management desk' : 'Review desk'}
          </span>
          <h1>Complaint <em>Inbox</em></h1>
          <p>Every concern, one calm workspace. Review, respond, and close the loop.</p>
          <div className="complaint-inbox-hero-meta">
            <span><Sparkles size={13} />{counts.all} total concerns</span>
            <span><CircleCheck size={13} />{counts.resolved + counts.closed} completed</span>
          </div>
        </div>
        <div className="complaint-inbox-hero-actions">
          <button type="button" className="complaint-refresh" onClick={reload} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'complaint-spin' : ''} />Refresh
          </button>
        </div>
        <MessageSquareWarning className="complaint-hero-watermark" size={180} strokeWidth={0.8} />
      </header>

      <div className="complaint-inbox-stats">
        <article>
          <span className="open"><Inbox size={19} /></span>
          <div><b>{counts.open}</b><small>Open concerns</small></div>
          <i>Needs review</i>
        </article>
        <article>
          <span className="progress"><Clock3 size={19} /></span>
          <div><b>{counts.in_progress}</b><small>In progress</small></div>
          <i>Being handled</i>
        </article>
        <article>
          <span className="resolved"><CheckCircle2 size={19} /></span>
          <div><b>{counts.resolved + counts.closed}</b><small>Completed</small></div>
          <i>Loop closed</i>
        </article>
        <article className={urgentCount ? 'has-urgent' : ''}>
          <span className="urgent"><AlertCircle size={19} /></span>
          <div><b>{urgentCount}</b><small>Urgent active</small></div>
          <i>{urgentCount ? 'Priority attention' : 'All clear'}</i>
        </article>
      </div>

      <div className="complaint-inbox-tools">
        <div className="complaint-filters" aria-label="Filter complaints">
          <Filter size={15} />
          {STATUS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? 'on' : ''}
              onClick={() => setFilter(value)}
            >
              {label}<b>{counts[value]}</b>
            </button>
          ))}
        </div>
        <label className="complaint-inbox-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title, staff, code..."
            aria-label="Search complaints"
          />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={14} /></button>}
        </label>
      </div>

      {error && <div className="complaint-inbox-error"><AlertCircle size={16} />{error}</div>}

      <div className="complaint-inbox-workspace">
        <section className="complaint-queue-panel">
          <div className="complaint-panel-head">
            <div>
              <span>CONCERN QUEUE</span>
              <h3>Latest complaints <b>{visible.length}</b></h3>
            </div>
            <small>Newest first</small>
          </div>

          <div className="complaint-inbox-list">
            {visible.slice(0, 20).map((item) => (
              <button
                type="button"
                className={`complaint-inbox-row${selected?.id === item.id ? ' selected' : ''}`}
                key={item.id}
                onClick={() => openComplaint(item)}
              >
                <span className={`complaint-inbox-icon ${item.priority}`}>
                  <MessageSquareWarning size={19} />
                </span>
                <span className="complaint-inbox-copy">
                  <span><b>{item.title}</b><em>{item.code}</em></span>
                  <small>{item.submitter?.name || 'Staff'} · {CATEGORY[item.category] || titleCase(item.category)}</small>
                  <span className="complaint-row-meta">
                    <i className={`priority-${item.priority}`}>{titleCase(item.priority)}</i>
                    <time>{dateTime(item.createdAt)}</time>
                  </span>
                </span>
                <span className={`complaint-inbox-status ${item.status}`}>{LABEL[item.status] || titleCase(item.status)}</span>
                <ChevronRight size={16} />
              </button>
            ))}
            {!loading && visible.length === 0 && (
              <div className="complaint-inbox-empty">
                <CheckCircle2 size={38} />
                <b>No complaints in this view</b>
                <span>New staff concerns will appear here automatically.</span>
              </div>
            )}
            {loading && complaints.length === 0 && (
              <div className="complaint-inbox-empty"><Loader2 size={28} className="complaint-spin" />Loading complaints...</div>
            )}
          </div>
        </section>

        <aside className={`complaint-detail-panel${selected ? ' has-selection' : ''}`}>
          {selected ? (
            <>
              <div className="complaint-detail-top">
                <div>
                  <span className="complaint-detail-code">{selected.code}</span>
                  <h3>{selected.title}</h3>
                  <p>Submitted by <b>{selected.submitter?.name || 'Staff'}</b></p>
                </div>
                <span className={`complaint-inbox-status ${selected.status}`}>
                  {LABEL[selected.status] || titleCase(selected.status)}
                </span>
              </div>

              <div className="complaint-detail-meta">
                <span>Category<b>{CATEGORY[selected.category] || titleCase(selected.category)}</b></span>
                <span>Priority<b className={`priority-${selected.priority}`}>{titleCase(selected.priority)}</b></span>
                <span>Submitted<b>{dateTime(selected.createdAt)}</b></span>
              </div>

              <div className="complaint-detail-message">
                <span>{canManage ? 'STAFF MESSAGE' : 'MESSAGE'}</span>
                <p>{selected.description}</p>
              </div>

              {selected.imageUrl && (
                <a className="complaint-attachment-preview" href={selected.imageUrl} target="_blank" rel="noreferrer">
                  <img src={selected.imageUrl} alt={`Attachment for ${selected.title}`} />
                  <span>View attached image</span>
                </a>
              )}

              {selected.resolution && (
                <div className="complaint-resolution-note">
                  <span><CheckCircle2 size={14} />{canManage ? 'MANAGEMENT NOTE' : 'RESOLUTION'}</span>
                  <p>{selected.resolution}</p>
                </div>
              )}

              <div className="complaint-detail-fields">
                <label>
                  Update status
                  <select value={status} onChange={(event) => setStatus(event.target.value)}>
                    {STATUS.slice(1).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  {canManage ? 'Resolution / management note' : 'Resolution note'}
                  <textarea
                    value={resolution}
                    onChange={(event) => setResolution(event.target.value)}
                    maxLength={2000}
                    rows={4}
                    placeholder="Add the action taken or response for the staff member..."
                  />
                  <small>{resolution.length}/2000</small>
                </label>
              </div>

              {saveError && <div className="complaint-inbox-error"><AlertCircle size={16} />{saveError}</div>}

              <div className="complaint-detail-actions">
                <button type="button" className="complaint-inbox-secondary" onClick={() => setSelected(null)}>Close</button>
                <button
                  type="button"
                  className="complaint-inbox-save"
                  onClick={save}
                  disabled={saving || (['resolved', 'closed'].includes(status) && resolution.trim().length < 5)}
                >
                  {saving ? <Loader2 size={15} className="complaint-spin" /> : <CheckCircle2 size={15} />}
                  {saving ? 'Saving...' : 'Save update'}
                </button>
              </div>
            </>
          ) : (
            <div className="complaint-detail-placeholder">
              <span><MessageSquareWarning size={42} strokeWidth={1.3} /></span>
              <h3>Select a concern</h3>
              <p>Choose a complaint from the queue to read the full message and update its status.</p>
              <small><ShieldCheck size={13} />{canManage ? 'Management workspace' : 'Review workspace'}</small>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
