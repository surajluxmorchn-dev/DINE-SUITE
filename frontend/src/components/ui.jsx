
/* Page Header */
export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div className="page-head-content">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>

      {children && (
        <div className="page-head-actions">
          {children}
        </div>
      )}
    </div>
  );
}

/* Dashboard Stat Card */
export function StatCard({ icon, label, value, hint }) {
  return (
    <div className="stat">
      <div className="stat-icon">{icon}</div>

      <div className="stat-content">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>

        {hint && (
          <div className="stat-hint">{hint}</div>
        )}
      </div>
    </div>
  );
}

/* Common Card */
export function Card({
  title,
  action,
  children,
  className = "",
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-head">
          {title && <h3>{title}</h3>}

          {action && (
            <div className="panel-action">
              {action}
            </div>
          )}
        </div>
      )}

      <div className="panel-content">
        {children}
      </div>
    </section>
  );
}

/* Badge */
export const Badge = ({
  tone = "gray",
  children,
}) => {
  return (
    <span className={`badge b-${tone}`}>
      {children}
    </span>
  );
};

/* Order Status Colors */
export const STATUS_TONE = {
  draft: "gray",
  new: "blue",
  accepted: "cyan",
  preparing: "amber",
  ready: "green",
  served: "purple",
  paid: "gray",
  cancelled: "red",
};

/* Order Status Badge */
export const StatusBadge = ({ status }) => {
  const tone = STATUS_TONE[status] || "gray";

  return (
    <Badge tone={tone}>
      {status}
    </Badge>
  );
};

/* Common Table */
export function Table({ head = [], children }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((heading, index) => (
              <th key={`${heading}-${index}`}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {children}
        </tbody>
      </table>
    </div>
  );
}

/* Empty State */
export const Empty = ({ text }) => {
  return (
    <div className="empty">
      {text}
    </div>
  );
};
