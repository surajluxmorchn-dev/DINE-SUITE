import { Outlet } from "react-router-dom";
import KitchenSidebar from "../components/layout/KitchenSidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";
import "./KitchenDashboardLayout.css";

export default function KitchenDashboardLayout() {
  return (
    <div className="dinesuite-layout app kitchen-dashboard-layout">
      <KitchenSidebar />
      <div className="dinesuite-main">
        <Topbar />
        <main className="dinesuite-content"><Outlet /></main>
      </div>
    </div>
  );
}
