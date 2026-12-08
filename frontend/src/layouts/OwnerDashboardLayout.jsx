import { Outlet } from "react-router-dom";
import OwnerSidebar from "../components/layout/OwnerSidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";
import "./OwnerDashboardLayout.css";

export default function OwnerDashboardLayout() {
  return (
    <div className="dinesuite-layout app owner-dashboard-layout">
      <OwnerSidebar />
      <div className="dinesuite-main">
        <Topbar />
        <main className="dinesuite-content"><Outlet /></main>
      </div>
    </div>
  );
}
