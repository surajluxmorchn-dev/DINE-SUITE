// frontend/src/components/HelpCenter.jsx
/* Advanced full-screen Help Center:
   - Hero with live counters
   - Tabbed workspace: New request · My requests · Quick answers
   - Step-based composer with category cards, priority pills
   - Timeline status view for submitted requests            */

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  HelpCircle,
  ImagePlus,
  Inbox,
  LifeBuoy,
  Loader2,
  MessageSquarePlus,
  MessagesSquare,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { createPortal } from "react-dom";
import { useApi } from "../hooks/useApi.js";
import { api, errorMessage } from "../services/api.js";
import { dateTime } from "../utils/format.js";
import "./HelpCenter.css";

const CATEGORIES = [
  {
    value: "service",
    label: "Service",
    icon: "🤝",
    hint: "Order flow, table or guest issues",
  },
  {
    value: "staff",
    label: "Staff",
    icon: "👥",
    hint: "Team conduct or coordination",
  },
  {
    value: "food",
    label: "Food & Quality",
    icon: "🍽️",
    hint: "Taste, freshness, presentation",
  },
  {
    value: "billing",
    label: "Billing",
    icon: "💳",
    hint: "Charges, splits, refunds",
  },
  {
    value: "cleanliness",
    label: "Cleanliness",
    icon: "🧼",
    hint: "Hygiene and upkeep",
  },
  {
    value: "facilities",
    label: "Facilities",
    icon: "🪑",
    hint: "Equipment, furniture, utilities",
  },
  {
    value: "other",
    label: "Other",
    icon: "✨",
    hint: "Anything else we should know",
  },
];

const PRIORITIES = [
  { value: "low", label: "Low", note: "When you get a chance" },
  { value: "normal", label: "Normal", note: "Standard response time" },
  { value: "high", label: "High", note: "Needs attention today" },
  { value: "urgent", label: "Urgent", note: "Service is impacted now" },
];

const STATUS_FLOW = ["open", "in_progress", "resolved"];
const STATUS_LABEL = {
  open: "Submitted",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

const QUICK_ANSWERS = [
  {
    q: "How fast will someone respond?",
    a: "Urgent requests are picked up during service hours within minutes. Normal ones are reviewed by the manager the same day.",
  },
  {
    q: "Who sees my request?",
    a: "Only the manager and owner. Your name is attached so they can follow up with you directly if needed.",
  },
  {
    q: "Can I track what happened?",
    a: 'Yes — every request appears under "My requests" with a live status: Submitted → In progress → Resolved.',
  },
  {
    q: "What counts as urgent?",
    a: "Anything stopping service right now: billing failure, equipment down, or a guest-facing problem that cannot wait.",
  },
];

const STEPS = ["Category", "Details", "Priority & send"];

const EMPTY = {
  category: "service",
  priority: "normal",
  title: "",
  description: "",
};

export default function HelpCenter({ role }) {
  const { data, loading, reload } = useApi("complaints/?mine=1", {
    poll: 30000,
  });
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("new");
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [successCode, setSuccessCode] = useState("");
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState("");

  const complaints = Array.isArray(data) ? data : [];
  const activeCount = complaints.filter((item) =>
    ["open", "in_progress"].includes(item.status),
  ).length;
  const resolvedCount = complaints.filter((item) =>
    ["resolved", "closed"].includes(item.status),
  ).length;

  const canSubmit = useMemo(
    () => form.title.trim().length >= 3 && form.description.trim().length >= 10,
    [form],
  );

  useEffect(() => {
    if (!attachment) {
      setAttachmentPreview("");
      return;
    }
    const previewUrl = URL.createObjectURL(attachment);
    setAttachmentPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [attachment]);

  const close = () => {
    setOpen(false);
    setError("");
    setSuccessCode("");
    setStep(0);
  };

  const update = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));

  const next = () =>
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  const back = () => setStep((current) => Math.max(current - 1, 0));

  const submit = async () => {
    setSending(true);
    setError("");
    const body = attachment ? new FormData() : form;
    if (attachment) {
      Object.entries(form).forEach(([key, value]) => body.set(key, value));
      body.set("image", attachment);
    }
    const response = await api("complaints/", { method: "POST", body });
    setSending(false);
    if (!response.ok) {
      setError(errorMessage(response.data));
      return;
    }
    setForm(EMPTY);
    setAttachment(null);
    setStep(0);
    setSuccessCode(response.data?.code || "HC");
    await reload();
    setTab("mine");
  };

  return (
    <>
      <button
        type="button"
        className="hc-launcher"
        onClick={() => setOpen(true)}
        aria-label="Open help center"
      >
        <LifeBuoy size={20} />
        <span>Help Center</span>
        {activeCount > 0 && <b>{activeCount}</b>}
      </button>

      {open &&
        createPortal(
          <div
            className="hc-overlay"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <section
              className="hc-shell"
              role="dialog"
              aria-modal="true"
              aria-label="Help center"
            >
              <header className="hc-hero">
                <div className="hc-hero-copy">
                  <span className="hc-kicker">
                    <Sparkles size={13} />{" "}
                    {role ? `${role} support desk` : "Support desk"}
                  </span>
                  <h1>
                    How can we <em>help</em> you?
                  </h1>
                  <p>
                    Raise a request, track its progress and get answers — all in
                    one place.
                  </p>
                </div>
                <div className="hc-hero-stats">
                  <div>
                    <Inbox size={16} />
                    <div>
                      <b>{activeCount}</b>
                      <small>Active</small>
                    </div>
                  </div>
                  <div>
                    <CheckCircle2 size={16} />
                    <div>
                      <b>{resolvedCount}</b>
                      <small>Resolved</small>
                    </div>
                  </div>
                  <div>
                    <MessagesSquare size={16} />
                    <div>
                      <b>{complaints.length}</b>
                      <small>Total</small>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="hc-close"
                  onClick={close}
                  aria-label="Close help center"
                >
                  <X size={18} />
                </button>
              </header>

              <nav className="hc-tabs" aria-label="Help center sections">
                {[
                  ["new", "New request", MessageSquarePlus],
                  ["mine", "My requests", Clock3],
                  ["answers", "Quick answers", HelpCircle],
                ].map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    className={`hc-tab${tab === key ? " on" : ""}`}
                    onClick={() => setTab(key)}
                  >
                    <Icon size={16} />
                    {label}
                    {key === "mine" && activeCount > 0 && <i>{activeCount}</i>}
                  </button>
                ))}
              </nav>

              <div className="hc-body">
                {tab === "new" && (
                  <section className="hc-composer">
                    <ol className="hc-steps" aria-label="Progress">
                      {STEPS.map((label, index) => (
                        <li
                          key={label}
                          className={
                            index === step ? "on" : index < step ? "done" : ""
                          }
                        >
                          <span>
                            {index < step ? <Check size={12} /> : index + 1}
                          </span>
                          {label}
                        </li>
                      ))}
                    </ol>

                    {step === 0 && (
                      <div className="hc-cat-grid">
                        {CATEGORIES.map((cat) => (
                          <button
                            key={cat.value}
                            type="button"
                            className={`hc-cat${form.category === cat.value ? " picked" : ""}`}
                            onClick={() => {
                              update("category", cat.value);
                              next();
                            }}
                          >
                            <span className="hc-cat-ico">{cat.icon}</span>
                            <b>{cat.label}</b>
                            <small>{cat.hint}</small>
                            {form.category === cat.value && (
                              <i className="hc-cat-check">
                                <Check size={13} />
                              </i>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {step === 1 && (
                      <div className="hc-details">
                        <label>
                          <span>Title</span>
                          <input
                            value={form.title}
                            onChange={(event) =>
                              update("title", event.target.value)
                            }
                            maxLength={120}
                            placeholder="Short summary — e.g. Billing machine not printing"
                            autoFocus
                          />
                          <small>{form.title.length}/120</small>
                        </label>
                        <label>
                          <span>What happened?</span>
                          <textarea
                            value={form.description}
                            onChange={(event) =>
                              update("description", event.target.value)
                            }
                            maxLength={3000}
                            rows={7}
                            placeholder="Describe the issue and what help you need. Include time, table or order numbers if relevant..."
                          />
                          <small className="hc-desc-count">
                            {form.description.length}/3000
                          </small>
                        </label>
                        <div className="hc-attachment">
                          <span className="hc-attachment-title">Attach an image <small>(optional, max 5 MB)</small></span>
                          <label className="hc-upload">
                            <ImagePlus size={17} />
                            <span>{attachment ? "Change image" : "Choose image"}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (!file) return;
                                if (!file.type.startsWith("image/")) {
                                  setError("Choose a valid image file.");
                                  return;
                                }
                                if (file.size > 5 * 1024 * 1024) {
                                  setError("Image must be 5 MB or smaller.");
                                  return;
                                }
                                setError("");
                                setAttachment(file);
                              }}
                            />
                          </label>
                          {attachment && (
                            <div className="hc-attachment-preview">
                              <img src={attachmentPreview} alt="Selected attachment preview" />
                              <span title={attachment.name}>{attachment.name}</span>
                              <button type="button" onClick={() => setAttachment(null)} aria-label="Remove attached image">
                                <X size={15} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {step === 2 && (
                      <div className="hc-priority">
                        <span className="hc-priority-title">
                          How urgent is this?
                        </span>
                        <div className="hc-priority-grid">
                          {PRIORITIES.map((p) => (
                            <button
                              key={p.value}
                              type="button"
                              className={`hc-pri ${p.value}${form.priority === p.value ? " picked" : ""}`}
                              onClick={() => update("priority", p.value)}
                            >
                              <b>{p.label}</b>
                              <small>{p.note}</small>
                            </button>
                          ))}
                        </div>

                        <div className="hc-review">
                          <div>
                            <small>Category</small>
                            <b>
                              {
                                CATEGORIES.find(
                                  (c) => c.value === form.category,
                                )?.label
                              }
                            </b>
                          </div>
                          <div>
                            <small>Title</small>
                            <b>{form.title || "—"}</b>
                          </div>
                          <div>
                            <small>Description</small>
                            <p>{form.description || "—"}</p>
                          </div>
                          {attachment && (
                            <div>
                              <small>Attachment</small>
                              <b>{attachment.name}</b>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {error && (
                      <div className="hc-alert" role="alert">
                        <AlertCircle size={16} />
                        {error}
                      </div>
                    )}

                    <footer className="hc-compose-foot">
                      <button
                        type="button"
                        className="hc-ghost"
                        onClick={step === 0 ? close : back}
                      >
                        {step === 0 ? (
                          "Cancel"
                        ) : (
                          <>
                            <ArrowLeft size={15} /> Back
                          </>
                        )}
                      </button>
                      {step < 2 ? (
                        <button type="button" className="hc-cta" onClick={next}>
                          Continue <ArrowRight size={15} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="hc-cta"
                          onClick={submit}
                          disabled={!canSubmit || sending}
                        >
                          {sending ? (
                            <Loader2 size={15} className="hc-spin" />
                          ) : (
                            <Send size={15} />
                          )}
                          {sending ? "Sending..." : "Send request"}
                        </button>
                      )}
                    </footer>
                  </section>
                )}

                {tab === "mine" && (
                  <section className="hc-mine">
                    {successCode && (
                      <div className="hc-success" role="status">
                        <CheckCircle2 size={17} />
                        Request <b>{successCode}</b> submitted. Track it below.
                      </div>
                    )}

                    {loading && complaints.length === 0 && (
                      <div className="hc-empty">
                        <Loader2 size={26} className="hc-spin" />
                        Loading your requests...
                      </div>
                    )}

                    {!loading && complaints.length === 0 && (
                      <div className="hc-empty">
                        <Inbox size={34} />
                        <b>No requests yet</b>
                        <span>
                          Raise one from the "New request" tab — it lands
                          directly with the manager and owner.
                        </span>
                      </div>
                    )}

                    {complaints.map((item) => {
                      const flowIndex = STATUS_FLOW.indexOf(item.status);
                      return (
                        <article className="hc-request" key={item.id}>
                          <header>
                            <div>
                              <span className="hc-code">{item.code}</span>
                              <h3>{item.title}</h3>
                              <small>{dateTime(item.createdAt)}</small>
                            </div>
                            <span className={`hc-state ${item.status}`}>
                              <i />
                              {STATUS_LABEL[item.status] || item.status}
                            </span>
                          </header>
                          <p className="hc-request-text">{item.description}</p>
                          {item.imageUrl && (
                            <a className="hc-request-image" href={item.imageUrl} target="_blank" rel="noreferrer">
                              <img src={item.imageUrl} alt={`Attachment for ${item.title}`} />
                              View attached image
                            </a>
                          )}

                          <div
                            className="hc-timeline"
                            aria-label="Request progress"
                          >
                            {STATUS_FLOW.map((s, index) => (
                              <div
                                key={s}
                                className={`hc-track${flowIndex >= index ? " reached" : ""}${flowIndex === index ? " now" : ""}`}
                              >
                                <span>
                                  {flowIndex > index ? (
                                    <Check size={11} />
                                  ) : (
                                    index + 1
                                  )}
                                </span>
                                <small>{STATUS_LABEL[s]}</small>
                              </div>
                            ))}
                          </div>

                          {item.resolution && (
                            <div className="hc-resolution">
                              <CheckCircle2 size={14} />
                              <p>{item.resolution}</p>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>
                )}

                {tab === "answers" && (
                  <section className="hc-answers">
                    {QUICK_ANSWERS.map((item, index) => (
                      <details
                        className="hc-answer"
                        key={item.q}
                        open={index === 0}
                      >
                        <summary>
                          <HelpCircle size={16} />
                          {item.q}
                          <ChevronDown size={15} />
                        </summary>
                        <p>{item.a}</p>
                      </details>
                    ))}
                    <div className="hc-answers-foot">
                      <LifeBuoy size={18} />
                      <p>
                        Still stuck? Raise a request from the <b>New request</b>{" "}
                        tab — the manager and owner will pick it up.
                      </p>
                    </div>
                  </section>
                )}
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
