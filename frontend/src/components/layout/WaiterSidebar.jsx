import Sidebar from "./Sidebar.jsx";

import "./WaiterSidebar.css";

export default function WaiterSidebar() {
  return (
    <Sidebar
      role="waiter"
      className="waiter-sidebar"
      brand={{ name: "Lux Cafe", subtitle: "", icon: "chef" }}
    />
  );
}
