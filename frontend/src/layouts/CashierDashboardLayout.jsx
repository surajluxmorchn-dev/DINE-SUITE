import { Outlet } from "react-router-dom";
import CashierSidebar from "../components/layout/CashierSidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";
import "./CashierDashboardLayout.css";

export default function CashierDashboardLayout() {
  return (
    <div className="dinesuite-layout app cashier-dashboard-layout">
      <CashierSidebar />
      <div className="dinesuite-main">
        <Topbar />
        <main className="dinesuite-content"><Outlet /></main>
      </div>
    </div>
  );
}
