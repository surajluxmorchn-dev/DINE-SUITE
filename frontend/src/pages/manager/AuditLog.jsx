import { useEffect, useState } from 'react';
import { Badge, Card, Empty, PageHeader, Table } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { dateTime, inr } from '../../utils/format.js';

const LABEL = { payment_recorded: ['Payment recorded', 'green'], bill_cancelled: ['Bill cancelled', 'red'] };

export default function AuditLog() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api('audit/').then((r) => setRows(r.ok ? r.data : [])); }, []);

  return (
    <>
      <PageHeader title="Audit Log" subtitle="Payments and bill cancellations. Entries are never edited or deleted." />
      <Card>
        {rows === null ? <Empty text="Loading..." /> : rows.length === 0 ? <Empty text="No entries yet" /> : (
          <Table head={['When', 'Bill', 'Event', 'Amount', 'By', 'Authorized by', 'Details']}>
            {rows.map((a) => {
              const [text, tone] = LABEL[a.action] || [a.action, 'gray'];
              return (
                <tr key={a.id}>
                  <td>{dateTime(a.at)}</td><td>{a.bill}</td><td><Badge tone={tone}>{text}</Badge></td>
                  <td>{inr(a.amount)}</td><td>{a.actor}</td>
                  <td>{a.authorizedBy ? `${a.authorizedBy} • ${a.authorizedRole}` : '—'}</td><td>{a.reason}</td>
                </tr>);
            })}
          </Table>)}
      </Card>
    </>
  );
}
