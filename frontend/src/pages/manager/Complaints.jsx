// frontend/src/pages/manager/Complaints.jsx

import ComplaintInbox from '../../components/ComplaintInbox.jsx';

export default function ManagerComplaints() {
  return (
    <div className="manager-complaints-page">
      <ComplaintInbox canManage={true} />
    </div>
  );
}