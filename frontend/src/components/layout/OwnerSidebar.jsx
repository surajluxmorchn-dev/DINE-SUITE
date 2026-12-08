import Sidebar from "./Sidebar.jsx";

import "./OwnerSidebar.css";

export default function OwnerSidebar() {
  return <Sidebar role="owner" className="owner-sidebar" showComplaint={false} />;
}
