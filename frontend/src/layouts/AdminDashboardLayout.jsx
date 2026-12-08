import { Outlet } from "react-router-dom";
import AdminSidebar from "../components/layout/AdminSidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";
import "./AdminDashboardLayout.css";

export default function AdminDashboardLayout() {
  return (
    <div className="dinesuite-layout app admin-dashboard-layout">
      <AdminSidebar />
      <div className="dinesuite-main">
        <Topbar />
        <main className="dinesuite-content"><Outlet /></main>
      </div>
    </div>
  );
}
