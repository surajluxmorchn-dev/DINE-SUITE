# Separate role dashboards

Each role now has its own layout, sidebar component, and CSS files:

- OwnerDashboardLayout / OwnerSidebar
- ManagerDashboardLayout / ManagerSidebar (uses `src/components/assets/background1.png`)
- AdminDashboardLayout / AdminSidebar
- WaiterDashboardLayout / WaiterSidebar
- KitchenDashboardLayout / KitchenSidebar
- CashierDashboardLayout / CashierSidebar

Existing page components, role navigation configuration, API calls, and page content are retained. The original shared DashboardLayout and Sidebar files are retained for compatibility but are no longer selected by the role routes.
