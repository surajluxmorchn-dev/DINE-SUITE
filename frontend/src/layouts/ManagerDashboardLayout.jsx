import { Outlet } from "react-router-dom";
import ManagerSidebar from "../components/layout/ManagerSidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";
import "./ManagerDashboardLayout.css";

export default function ManagerDashboardLayout() {
  return (
    <div className="dinesuite-layout app manager-dashboard-layout">
      <ManagerSidebar />
      <div className="dinesuite-main">
        <Topbar />
        <main className="dinesuite-content"><Outlet /></main>
      </div>
    </div>
  );
}
