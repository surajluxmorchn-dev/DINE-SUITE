// frontend/src/components/layout/Sidebar.jsx

import { NavLink } from "react-router-dom";
import {
  Armchair,
  BookOpen,
  Boxes,
  CalendarDays,
  CalendarCheck2,
  CalendarClock,
  ChartColumn,
  ChefHat,
  CirclePlus,
  ClipboardList,
  Feather,
  Flame,
  LayoutDashboard,
  MessageSquareWarning,
  PackageSearch,
  ReceiptText,
  ScrollText,
  Settings,
  Store,
  Timer,
  Users,
  UtensilsCrossed,
  QrCode,
} from "lucide-react";

import { useAuth } from "../../context/AuthContext.jsx";
import { ROLE_CONFIG } from "../../routes/roleConfig.jsx";
import HelpCenter from "../HelpCenter.jsx";
import sidebarPhoto from "../../assets/sidebar-bg.jpg";

import "./Sidebar.css";

const NAV_ICONS = {
  Overview: LayoutDashboard,
  Dashboard: LayoutDashboard,
  "Manage Users": Users,
  "Complaint Inbox": MessageSquareWarning,
  Team: Users,
  "Staff & Shifts": Users,
  "Staff Management": Users,
  "Shift Dashboard": CalendarDays,
  "Menu & Pricing": UtensilsCrossed,
  "Menu Availability": BookOpen,
  "Stock Alerts": PackageSearch,
  Inventory: Boxes,
  Reports: ChartColumn,
  Tables: Armchair,
  "Floor View": Armchair,
  "Floor & Tables": Armchair,
  "Reservations & Tables": Armchair,
  "Table Management": Armchair,
  Attendance: CalendarCheck2,
  Shift: CalendarClock,
  "Audit Log": ScrollText,
  "New Order": CirclePlus,
  "Add Items": CirclePlus,
  Orders: ClipboardList,
  "QR Order": QrCode,
  "Live Orders": ChefHat,
  "Kitchen Queue": ChefHat,
  Stations: Flame,
  "Prep Time": Timer,
  Billing: ReceiptText,
  "Billing & Invoicing": ReceiptText,
  Settings,
};

export default function Sidebar({ role: roleProp, className = "", brand, showComplaint = true }) {
  const { user } = useAuth();

  const role = roleProp || user?.role;
  const nav = ROLE_CONFIG[role]?.nav || [];

  return (
    <aside
      className={`dinesuite-sidebar${className ? ` ${className}` : ""}`}
      style={{ "--sidebar-photo": `url(${sidebarPhoto})` }}
    >
      <div className="sidebar-brand">
        <span className="sidebar-feather" aria-hidden="true">
          {brand?.icon === "chef" ? <ChefHat size={26} strokeWidth={1.4} /> : <Feather size={26} strokeWidth={1.4} />}
        </span>
        <span className="sidebar-wordmark">{brand?.name || "LUX"}</span>
        <span className="sidebar-sub">{brand?.subtitle || "CAFE"}</span>
      </div>

      <nav
        className="sidebar-navigation"
        aria-label={role ? `${ROLE_CONFIG[role]?.label || ""} navigation` : "Main navigation"}
      >
        {nav.map(([path, label]) => {
          const Icon = NAV_ICONS[label] || Store;

          return (
            <NavLink
              key={path || "home"}
              to={path ? `/${role}/${path}` : `/${role}`}
              end={path === ""}
              className={({ isActive }) =>
                `sidebar-link${isActive ? " active" : ""}`
              }
            >
              <span className="sidebar-icon" aria-hidden="true">
                <Icon size={18} strokeWidth={1.7} />
              </span>
              <span className="sidebar-label">{label}</span>
            </NavLink>
          );
        })}

        {showComplaint && <HelpCenter role={role} />}
      </nav>

      <div className="sidebar-bottom" />
    </aside>
  );
}