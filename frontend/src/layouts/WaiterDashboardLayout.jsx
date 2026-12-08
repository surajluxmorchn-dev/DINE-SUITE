import { Outlet } from "react-router-dom";
import WaiterSidebar from "../components/layout/WaiterSidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";
import "./WaiterDashboardLayout.css";

export default function WaiterDashboardLayout() {
  return (
    <div className="dinesuite-layout app waiter-dashboard-layout">
      <WaiterSidebar />
      <div className="dinesuite-main">
        <Topbar />
        <main className="dinesuite-content"><Outlet /></main>
      </div>
    </div>
  );
}
