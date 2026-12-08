// frontend/src/App.jsx

import { Navigate, Route, Routes } from "react-router-dom";

import OwnerDashboardLayout from "./layouts/OwnerDashboardLayout.jsx";
import ManagerDashboardLayout from "./layouts/ManagerDashboardLayout.jsx";
import AdminDashboardLayout from "./layouts/AdminDashboardLayout.jsx";
import WaiterDashboardLayout from "./layouts/WaiterDashboardLayout.jsx";
import KitchenDashboardLayout from "./layouts/KitchenDashboardLayout.jsx";
import CashierDashboardLayout from "./layouts/CashierDashboardLayout.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";
import { ROLE_CONFIG } from "./routes/roleConfig.jsx";

import Login from "./components/login/Login.jsx";
import ManagerRegister from "./components/login/ManagerRegister.jsx";
import AccountProfile from "./pages/account/AccountProfile.jsx";
import AccountSettings from "./pages/account/AccountSettings.jsx";
import QrCustomerOrder from "./pages/qr/QrCustomerOrder.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route
        path="/manager-register"
        element={<Navigate to="/owner-register" replace />}
      />

      <Route
        path="/owner-register"
        element={<ManagerRegister />}
      />
      <Route path="/qr-order/:tableNumber" element={<QrCustomerOrder />} />

      {Object.entries(ROLE_CONFIG).map(([role, config]) => {
        const Layout = {
          owner: OwnerDashboardLayout,
          manager: ManagerDashboardLayout,
          admin: AdminDashboardLayout,
          waiter: WaiterDashboardLayout,
          kitchen: KitchenDashboardLayout,
          cashier: CashierDashboardLayout,
        }[role];

        return (
          <Route
            key={role}
            path={`/${role}`}
            element={
              <ProtectedRoute role={role}>
                <Layout />
              </ProtectedRoute>
            }
          >
            {config.routes.map((route) =>
              route.index ? (
                <Route
                  key={`${role}-dashboard`}
                  index
                  element={<route.element />}
                />
              ) : (
                <Route
                  key={`${role}-${route.path}`}
                  path={route.path}
                  element={<route.element />}
                />
              )
            )}

            <Route path="profile" element={<AccountProfile />} />
            <Route path="settings" element={<AccountSettings />} />

            <Route
              path="*"
              element={
                <Navigate
                  to={`/${role}`}
                  replace
                />
              }
            />
          </Route>
        );
      })}

      <Route
        path="/"
        element={<Navigate to="/login" replace />}
      />

      <Route
        path="*"
        element={<Navigate to="/login" replace />}
      />
    </Routes>
  );
}