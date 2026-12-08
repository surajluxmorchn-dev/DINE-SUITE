import { Outlet } from "react-router-dom";

import Sidebar from "../components/layout/Sidebar.jsx";
import Topbar from "../components/layout/Topbar.jsx";

import "./DashboardLayout.css";

export default function DashboardLayout() {
  return (
    <div className="dinesuite-layout app">
      <Sidebar />

      <div className="dinesuite-main">
        <Topbar />

        <main className="dinesuite-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}