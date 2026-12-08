# Spice Garden - Restaurant System (React + Django + MySQL)

Oru login page. Username + password. Role padi owner / manager / staff / waiter / kitchen / cashier panel ku poyidum.

## Folder structure
backend/
  config/            settings, urls
  accounts/          User model (role), login API, users API, permissions
frontend/src/
  pages/auth/        Login
  pages/owner/       Overview, Users
  pages/manager/     Overview, Inventory, Users
  pages/staff/       MyTasks
  pages/waiter/      Tables, NewOrder, Orders
  pages/kitchen/     KitchenBoard
  pages/cashier/     Billing, AddItems, AcceptPayment, BillCancel
  pages/manager/     AuditLog (manager + owner)
  layouts/           DashboardLayout (sidebar + topbar)
  components/        ui.jsx (StatCard, Card, Table, Badge), UserManagement
  routes/            ProtectedRoute, roleConfig (role -> menu + pages)
  context/ services/ hooks/ utils/ data/ styles/

## Run
1. MySQL:  CREATE DATABASE restaurant_db CHARACTER SET utf8mb4;
2. Backend:
     cd backend && python -m venv venv && venv\Scripts\activate   (Mac/Linux: source venv/bin/activate)
     pip install -r requirements.txt
     set DB_NAME=restaurant_db & set DB_USER=root & set DB_PASSWORD=yourpass   (Mac/Linux: export ...)
     python manage.py makemigrations accounts
     python manage.py migrate
     python manage.py seed_users
     python manage.py runserver
3. Frontend:  cd frontend && npm install && npm run dev   -> http://localhost:5173

## Demo logins (username / password)
owner / Owner@123, manager / Manager@123, staff / Staff@123,
waiter / Waiter@123, kitchen / Kitchen@123, cashier / Cashier@123

## Cashier module (real Django + MySQL)
backend/restaurant/   MenuItem, Order, OrderItem, Bill, Payment, AuditEntry + API
  GET  /api/menu/                     menu for all roles
  GET/POST /api/orders/               waiter / cashier create orders (one open order per table)
  PUT  /api/orders/<id>/items/        Add items & quantities (replaces the item list while bill is open)
  POST /api/orders/<id>/status/       kitchen: new->preparing->ready, waiter: ready->served
  GET  /api/bills/, /api/bills/<id>/, /api/bills/summary/
  POST /api/bills/<id>/pay/           split payment (cash + UPI + card) or draft=true to save a draft
  POST /api/bills/<id>/cancel/        needs a manager/owner username + password as authorization code
  GET  /api/audit/                    manager / owner
Frontend cashier screens: Billing (list), Add Items, Accept Payments (/cashier/pay/:id), Bill Cancellation (/cashier/cancel/:id).

Rules enforced by the backend: amounts are computed on the server (items + 5% service charge + 5% tax - discount),
a payment must add up exactly to the total, UPI needs a reference, a paid/cancelled bill cannot be paid again,
cancelling keeps the bill, adds negative "reversal" payments and an audit entry. Change SERVICE_CHARGE_PCT / TAX_PCT /
TABLE_COUNT through environment variables.

Extra setup after pulling this version:
     python manage.py makemigrations restaurant   (a migration is already included, so just migrate)
     python manage.py migrate
     python manage.py seed_menu
     python manage.py test restaurant

## Note
Login, users, menu, orders, bills, payments and audit are all saved in MySQL now.
Inventory / tasks / owner + manager overview numbers are still demo data.
