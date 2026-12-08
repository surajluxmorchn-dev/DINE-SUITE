"""Menu & Pricing, Inventory, Staff, Reports and sign-up."""
from datetime import timedelta
from decimal import Decimal

from django.core.management import call_command
from django.utils import timezone
from django.core.cache import cache
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from restaurant.models import Table
from inventory.models import StockItem
from restaurant.models import MenuChange, MenuItem, Notification


class Base(APITestCase):
    def setUp(self):
        call_command("seed_menu", verbosity=0)
        Table.objects.bulk_create([Table(number=n, seats=4) for n in range(1, 11)])
        for role in ("waiter", "kitchen", "cashier", "manager", "staff", "owner"):
            User.objects.create_user(username=role, password=f"{role.title()}@123", first_name=role.title(), role=role)

    def as_(self, role):
        c = APIClient()
        c.force_authenticate(User.objects.get(username=role))
        return c


class SignUpTests(Base):
    def setUp(self):
        super().setUp()
        cache.clear()
    body = {"first_name": "Ravi", "username": "ravi", "email": "ravi.kumar@gmail.com", "phone": "+91 98765 43210", "password": "Ravi@12345", "confirm_password": "Ravi@12345"}

    def test_public_registration_cannot_create_staff_or_a_second_owner(self):
        for path in ("/api/auth/register/", "/api/auth/register-owner/"):
            r = APIClient().post(path, {**self.body, "role": "waiter"}, format="json")
            self.assertEqual(r.status_code, 403, r.data)
        self.assertFalse(User.objects.filter(username="ravi").exists())
        self.assertEqual(User.objects.filter(role="manager").count(), 1)

    def test_register_validation(self):
        c = APIClient()
        self.assertIn("confirm_password", c.post("/api/auth/register/", {**self.body, "confirm_password": "other"}, format="json").data)
        self.assertIn("username", c.post("/api/auth/register/", {**self.body, "username": "owner"}, format="json").data)
        self.assertIn("password", c.post("/api/auth/register/", {**self.body, "password": "weak", "confirm_password": "weak"}, format="json").data)

    def test_cors_allows_any_local_vite_port(self):
        for origin in ("http://localhost:5174", "http://127.0.0.1:5199"):
            r = APIClient().options("/api/auth/register/", HTTP_ORIGIN=origin, HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST")
            self.assertEqual(r["Access-Control-Allow-Origin"], origin)
        r = APIClient().options("/api/auth/register/", HTTP_ORIGIN="http://evil.example", HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST")
        self.assertNotIn("Access-Control-Allow-Origin", r)


class MenuAdminTests(Base):
    def test_only_manager_or_owner(self):
        self.assertEqual(self.as_("waiter").get("/api/menu/admin/").status_code, 403)
        self.assertEqual(self.as_("kitchen").post("/api/menu/admin/", {}, format="json").status_code, 403)

    def test_create_validate_edit_price_history_archive(self):
        m = self.as_("manager")
        r = m.post("/api/menu/admin/", {"name": "Mango Lassi", "category": "Drinks", "price": "90", "station": "beverage", "prepMinutes": 4,
                                        "variants": [{"name": "Large", "price": 30}], "image": "https://x.test/a.jpg"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        pk = r.data["id"]
        self.assertIn("name", m.post("/api/menu/admin/", {"name": "mango lassi", "category": "Drinks", "price": 5}, format="json").data)   # duplicate
        self.assertIn("price", m.post("/api/menu/admin/", {"name": "Free", "category": "Drinks", "price": -1}, format="json").data)
        self.assertIn("image", m.patch(f"/api/menu/admin/{pk}/", {"image": "javascript:alert(1)"}, format="json").data)
        self.assertIn("station", m.post("/api/menu/admin/", {"name": "Odd", "category": "x1", "price": 5, "station": "moon"}, format="json").data)
        self.assertEqual(m.patch(f"/api/menu/admin/{pk}/", {"price": "100"}, format="json").status_code, 200)
        self.assertTrue(MenuChange.objects.filter(item_name="Mango Lassi", field="price", old="90.00", new="100.00").exists())
        # it is on the waiter's menu with the new price
        self.assertEqual({x["name"]: x["price"] for x in self.as_("waiter").get("/api/menu/").data}["Mango Lassi"], 100.0)
        # archive: gone from the menu, cannot be ordered, history stays
        self.assertEqual(m.delete(f"/api/menu/admin/{pk}/").status_code, 204)
        self.assertNotIn("Mango Lassi", [x["name"] for x in self.as_("waiter").get("/api/menu/?all=1").data])
        r = self.as_("waiter").post("/api/orders/", {"table": 1, "items": [{"menuItem": pk, "qty": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_old_bill_keeps_old_price(self):
        item = MenuItem.objects.get(name="Paneer Tikka")
        r = self.as_("waiter").post("/api/orders/", {"table": 1, "items": [{"menuItem": item.id, "qty": 1}]}, format="json")
        self.assertEqual(r.status_code, 201)
        self.as_("owner").patch(f"/api/menu/admin/{item.id}/", {"price": 999}, format="json")
        o = self.as_("waiter").get(f"/api/orders/{r.data['id']}/").data
        self.assertEqual(o["items"][0]["price"], 220.0)


class InventoryTests(Base):
    def item(self, **kw):
        body = {"name": "Sugar", "unit": "kg", "quantity": 10, "minimum": 4, "cost": 45, **kw}
        r = self.as_("manager").post("/api/inventory/items/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data["id"]

    def move(self, pk, kind, qty, role="manager", **kw):
        return self.as_(role).post(f"/api/inventory/items/{pk}/move/", {"kind": kind, "quantity": qty, **kw}, format="json")

    def test_stock_flow_and_history(self):
        pk = self.item()
        self.assertEqual(self.move(pk, "in", 5).data["quantity"], 15.0)
        self.assertEqual(self.move(pk, "out", 3, role="kitchen").data["quantity"], 12.0)
        self.assertEqual(self.move(pk, "waste", 2, note="spilled").data["quantity"], 10.0)
        self.assertEqual(self.move(pk, "adjust", 9, note="monthly count").data["quantity"], 9.0)
        hist = self.as_("manager").get(f"/api/inventory/movements/?item={pk}").data
        self.assertEqual([h["kind"] for h in hist], ["adjust", "waste", "out", "in", "in"])   # newest first, opening stock last
        self.assertEqual(hist[0]["balance"], 9.0)

    def test_rules(self):
        pk = self.item()
        self.assertEqual(self.move(pk, "out", 11).status_code, 400)                   # cannot go below zero
        self.assertEqual(self.move(pk, "waste", 1).status_code, 400)                  # waste needs a reason
        self.assertEqual(self.move(pk, "in", 5, role="kitchen").status_code, 400)    # kitchen cannot receive stock
        self.assertEqual(self.move(pk, "out", 0).status_code, 400)
        self.assertEqual(self.as_("waiter").get("/api/inventory/items/").status_code, 403)
        self.assertEqual(self.as_("kitchen").post("/api/inventory/items/", {"name": "X1"}, format="json").status_code, 400)
        self.assertEqual(StockItem.objects.get(pk=pk).quantity, Decimal("10"))

    def test_low_stock_alert_once(self):
        pk = self.item()
        self.move(pk, "out", 5, role="kitchen")        # 5 left, above minimum 4
        self.assertEqual(Notification.objects.filter(kind="low_stock").count(), 0)
        self.move(pk, "out", 2, role="kitchen")        # 3 left -> crossed
        n = Notification.objects.filter(kind="low_stock")
        self.assertEqual(n.count(), 3)                 # manager, owner, kitchen
        self.move(pk, "out", 1, role="kitchen")        # still low, no second alert
        self.assertEqual(Notification.objects.filter(kind="low_stock").count(), 3)
        s = self.as_("manager").get("/api/inventory/summary/").data
        self.assertEqual((s["items"], s["low"], s["out"]), (1, 1, 0))


class StaffTests(Base):
    def test_assign_and_complete_task(self):
        staff = User.objects.get(username="staff")
        r = self.as_("manager").post("/api/staff/tasks/", {"title": "Polish glasses", "assigneeId": staff.pk, "priority": "high"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertTrue(Notification.objects.filter(user=staff, kind="task").exists())
        tid = r.data["id"]
        self.assertEqual(self.as_("waiter").patch(f"/api/staff/tasks/{tid}/", {"done": True}, format="json").status_code, 403)
        self.assertEqual(self.as_("staff").post("/api/staff/tasks/", {"title": "x y z", "assigneeId": staff.pk}, format="json").status_code, 403)
        self.assertEqual(self.as_("staff").patch(f"/api/staff/tasks/{tid}/", {"done": True}, format="json").data["done"], True)
        mine = self.as_("staff").get("/api/staff/tasks/").data
        self.assertEqual([t["title"] for t in mine], ["Polish glasses"])
        self.assertEqual(self.as_("manager").post("/api/staff/tasks/", {"title": "Nope", "assigneeId": User.objects.get(username="owner").pk}, format="json").status_code, 400)

    def test_daily_checklist_created_once(self):
        call_command("seed_staff", verbosity=0)
        a = self.as_("staff").get("/api/staff/tasks/").data
        b = self.as_("staff").get("/api/staff/tasks/").data
        self.assertEqual((len(a), len(b)), (5, 5))
        self.assertTrue(all(t["daily"] for t in a))

    def test_shift_rules_and_clock(self):
        w = User.objects.get(username="waiter")
        today = timezone.localdate().isoformat()
        m = self.as_("manager")
        self.assertEqual(m.post("/api/staff/shifts/", {"userId": w.pk, "date": today, "start": "09:00", "end": "17:00"}, format="json").status_code, 201)
        self.assertEqual(m.post("/api/staff/shifts/", {"userId": w.pk, "date": today, "start": "16:00", "end": "20:00"}, format="json").status_code, 400)  # overlap
        self.assertEqual(m.post("/api/staff/shifts/", {"userId": w.pk, "date": today, "start": "18:00", "end": "09:00"}, format="json").status_code, 400)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        self.assertEqual(m.post("/api/staff/shifts/", {"userId": w.pk, "date": yesterday, "start": "09:00", "end": "10:00"}, format="json").status_code, 400)
        self.assertEqual(self.as_("waiter").post("/api/staff/shifts/", {"userId": w.pk, "date": today, "start": "09:00", "end": "10:00"}, format="json").status_code, 403)
        self.assertEqual(len(self.as_("waiter").get("/api/staff/shifts/").data), 1)     # sees only own
        c = self.as_("waiter")
        self.assertEqual(c.post("/api/staff/clock-out/").status_code, 400)
        self.assertEqual(c.post("/api/staff/clock-in/").status_code, 201)
        self.assertEqual(c.post("/api/staff/clock-in/").status_code, 400)                # already in
        board = {r["name"]: r["state"] for r in m.get("/api/staff/today/").data}
        self.assertEqual(board["Waiter"], "working")
        self.assertEqual(c.post("/api/staff/clock-out/").status_code, 200)
        self.assertEqual(c.get("/api/staff/me/").data["open"], None)
        self.assertEqual(self.as_("owner").post("/api/staff/clock-in/").status_code, 403)
        self.assertEqual(len(m.get("/api/staff/attendance/").data), 1)

class StaffAccountValidationTests(Base):
    BODY = {
        "first_name": "Anita",
        "username": "anita_waiter",
        "email": "anita.ravi@gmail.com",
        "phone": "9876501234",
        "password": "Staff@12345",
        "confirm_password": "Staff@12345",
        "role": "waiter",
    }

    def test_owner_creates_validated_staff_account(self):
        r = self.as_("owner").post("/api/users/", self.BODY, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        u = User.objects.get(username="anita_waiter")
        self.assertEqual((u.email, u.phone, u.role, u.is_active), ("anita.ravi@gmail.com", "+919876501234", "waiter", True))
        self.assertTrue(u.check_password("Staff@12345"))
        self.assertNotEqual(u.password, "Staff@12345")

    def test_staff_creation_rejects_invalid_fields(self):
        invalid = {
            "first_name": {**self.BODY, "first_name": "A"},
            "username": {**self.BODY, "username": "ab"},
            "email": {**self.BODY, "email": "abc@x.com"},
            "phone": {**self.BODY, "phone": "1234567890"},
            "password": {**self.BODY, "password": "weak", "confirm_password": "weak"},
            "confirm_password": {**self.BODY, "confirm_password": "Other@12345"},
        }
        for field, body in invalid.items():
            with self.subTest(field=field):
                payload = body if field == "username" else {**body, "username": f"anita_{field}"}
                r = self.as_("owner").post("/api/users/", payload, format="json")
                self.assertEqual(r.status_code, 400, r.data)
                self.assertIn(field, r.data)
        self.assertFalse(User.objects.filter(username__startswith="anita_").exists())

    def test_password_rejects_similarity_to_username(self):
        body = {
            **self.BODY,
            "username": "staff123",
            "password": "Staff123@",
            "confirm_password": "Staff123@",
        }
        response = self.as_("owner").post("/api/users/", body, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("password", response.data)

    def test_duplicate_and_role_rules_remain_enforced(self):
        r = self.as_("owner").post("/api/users/", self.BODY, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertIn("username", self.as_("owner").post("/api/users/", self.BODY, format="json").data)
        self.assertIn("email", self.as_("owner").post("/api/users/", {**self.BODY, "username": "another_waiter"}, format="json").data)
        owner_payload = {**self.BODY, "username": "new_owner", "email": "new.owner@gmail.com", "role": "owner"}
        owner_response = self.as_("owner").post("/api/users/", owner_payload, format="json")
        self.assertEqual(owner_response.status_code, 201, owner_response.data)
        self.assertEqual(owner_response.data["role"], "owner")
        self.assertIn("new_owner", [u["username"] for u in self.as_("owner").get("/api/users/").data])
        new_owner_client = APIClient()
        new_owner_client.force_authenticate(User.objects.get(username="new_owner"))
        next_owner_payload = {**self.BODY, "username": "another_owner", "email": "another.owner@gmail.com", "role": "owner"}
        next_owner_response = new_owner_client.post("/api/users/", next_owner_payload, format="json")
        self.assertEqual(next_owner_response.status_code, 201, next_owner_response.data)
        self.assertEqual(next_owner_response.data["role"], "owner")
        self.assertIn("role", self.as_("owner").post("/api/users/", {**self.BODY, "username": "owner_admin", "email": "owner.admin@gmail.com", "role": "admin"}, format="json").data)
        self.assertIn("role", self.as_("manager").post("/api/users/", {**self.BODY, "username": "manager_owner", "email": "manager.owner@gmail.com", "role": "owner"}, format="json").data)
        self.assertIn("role", self.as_("manager").post("/api/users/", {**self.BODY, "username": "manager_admin", "email": "manager.admin@gmail.com", "role": "admin"}, format="json").data)
        self.assertIn("role", self.as_("manager").post("/api/users/", {**self.BODY, "username": "new_manager", "email": "new.manager@gmail.com", "role": "manager"}, format="json").data)


class ReportTests(Base):
    def paid_order(self, table=1, qty=2):
        o = self.as_("waiter").post("/api/orders/", {"table": table, "items": [{"menuItem": 1, "qty": qty}]}, format="json").data
        self.as_("kitchen").post(f"/api/orders/{o['id']}/status/", {"status": "accepted"}, format="json")
        bill = o["bill"]["id"]
        total = self.as_("cashier").get(f"/api/bills/{bill}/").data["total"]
        r = self.as_("cashier").post(f"/api/bills/{bill}/pay/", {"payments": [{"method": "cash", "amount": total}]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        return bill

    def test_numbers_add_up(self):
        self.paid_order(1, 2)     # 440 + 22 service + 23.10 tax = 485.10
        self.paid_order(2, 1)     # 220 + 11 + 11.55 = 242.55
        s = self.as_("manager").get("/api/reports/summary/?range=today").data
        self.assertEqual((s["revenue"], s["orders"], s["avgBill"]), (727.65, 2, 363.82))
        self.assertEqual(s["topDishes"][0], {"name": "Paneer Tikka", "qty": 3, "revenue": 660.0})
        self.assertEqual(s["byMethod"]["cash"], 727.65)
        self.assertEqual(sum(d["revenue"] for d in s["daily"]), 727.65)
        self.assertEqual(sum(h["orders"] for h in s["hourly"]), 2)
        self.assertEqual(s["waiters"][0]["orders"], 2)

    def test_cancelled_bill_leaves_revenue(self):
        b = self.paid_order(1, 2)
        self.paid_order(2, 1)
        r = self.as_("cashier").post(f"/api/bills/{b}/cancel/", {"authorizedBy": "manager", "authorizationCode": "Manager@123", "reason": "Customer left"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        s = self.as_("owner").get("/api/reports/summary/?range=today").data
        self.assertEqual((s["revenue"], s["orders"], s["cancelled"]["count"], s["byMethod"]["cash"]), (242.55, 1, 1, 242.55))

    def test_dashboard_and_permissions(self):
        self.paid_order()
        d = self.as_("owner").get("/api/reports/dashboard/").data
        self.assertEqual((d["today"]["orders"], d["live"]["openOrders"]), (1, 0))
        self.assertEqual(self.as_("cashier").get("/api/reports/summary/").status_code, 403)
        self.assertEqual(self.as_("waiter").get("/api/reports/dashboard/").status_code, 403)
        self.assertEqual(self.as_("manager").get("/api/reports/summary/?range=custom&from=2026-01-01&to=2026-12-31").status_code, 400)
        self.assertEqual(self.as_("manager").get("/api/reports/summary/?range=custom&from=2026-02-01&to=2026-01-01").status_code, 400)

    def test_csv_export_is_formula_safe(self):
        self.paid_order()
        User.objects.filter(username="waiter").update(first_name="=HYPERLINK(1)")
        r = self.as_("manager").get("/api/reports/export/?kind=bills&range=today")
        self.assertEqual(r.status_code, 200)
        body = r.content.decode()
        self.assertIn("'=HYPERLINK(1)", body)
        self.assertTrue(body.startswith("Bill,Order,Paid at"))
        self.assertIn("text/csv", r["Content-Type"])


class SettingsTests(Base):
    def test_owner_changes_rates_old_bills_keep_theirs(self):
        item_id = MenuItem.objects.get(name="Paneer Tikka").pk
        o = self.as_("waiter").post("/api/orders/", {"table": 1, "items": [{"menuItem": item_id, "qty": 2}]}, format="json").data
        bid = o["bill"]["id"]
        before = self.as_("cashier").get(f"/api/bills/{bid}/").data
        self.assertEqual((before["tax"], before["total"]), ("22.00", "484.00"))
        self.assertEqual(self.as_("manager").patch("/api/settings/", {"taxPct": 18}, format="json").status_code, 403)
        r = self.as_("owner").patch("/api/settings/", {"taxPct": 18, "servicePct": 0, "name": "Lux Cafe", "gstin": "33AAAAA0000A1Z5"}, format="json")
        self.assertEqual((r.status_code, r.data["taxPct"], r.data["name"]), (200, 18.0, "Lux Cafe"))
        self.assertEqual(self.as_("waiter").get("/api/settings/").data["servicePct"], 0.0)     # everyone can read
        same = self.as_("cashier").get(f"/api/bills/{bid}/").data
        self.assertEqual((same["tax"], same["total"], same["taxPct"]), ("22.00", "484.00", 5.0))  # old bill unchanged
        o2 = self.as_("waiter").post("/api/orders/", {"table": 2, "items": [{"menuItem": item_id, "qty": 2}]}, format="json").data
        new = self.as_("cashier").get(f"/api/bills/{o2['bill']['id']}/").data
        self.assertEqual((new["serviceCharge"], new["tax"], new["total"]), ("0.00", "22.00", "462.00"))   # dish GST remains 5%
        self.assertEqual((new["taxPct"], new["configuredTaxPct"]), (5.0, 18.0))
        self.assertEqual(self.as_("owner").patch("/api/settings/", {"taxPct": 90}, format="json").status_code, 400)
        self.assertEqual(self.as_("owner").patch("/api/settings/", {"name": " "}, format="json").status_code, 400)


class TableAdminTests(Base):
    def test_add_edit_remove_tables(self):
        m = self.as_("manager")
        self.assertEqual(m.post("/api/tables/", {"number": 11, "seats": 6, "floor": "Terrace"}, format="json").status_code, 201)
        self.assertEqual(m.post("/api/tables/", {"number": 11, "seats": 6}, format="json").status_code, 400)       # duplicate
        self.assertEqual(m.post("/api/tables/", {"number": 12, "seats": 99}, format="json").status_code, 400)
        self.assertEqual(m.post("/api/tables/", {"number": 12, "seats": 9}, format="json").status_code, 400)
        self.assertEqual(self.as_("waiter").post("/api/tables/", {"number": 13, "seats": 2}, format="json").status_code, 403)
        self.assertEqual(m.patch("/api/tables/11/", {"seats": 9}, format="json").status_code, 400)
        self.assertEqual(m.patch("/api/tables/11/", {"seats": 8, "floor": "Roof"}, format="json").data["seats"], 8)
        item = MenuItem.objects.filter(available=True, archived=False).order_by("pk").first()
        order = self.as_("waiter").post("/api/orders/", {"table": 11, "items": [{"menuItem": item.pk, "qty": 1}]}, format="json")
        self.assertEqual(order.status_code, 201, order.data)
        self.assertEqual(m.delete("/api/tables/11/").status_code, 400)                                           # in use
        self.assertEqual(m.delete("/api/tables/10/").status_code, 204)


class OwnerSetupTests(APITestCase):
    def setUp(self):
        cache.clear()  # the sign-up throttle (5/min) is shared across tests

    BODY = {"first_name": "Rajesh", "username": "rajesh", "email": "rajesh.kumar@gmail.com", "phone": "9876543210", "password": "Strong@2026", "confirm_password": "Strong@2026"}

    def test_legacy_registration_route_creates_only_an_active_owner(self):
        User.objects.filter(role="owner").delete()
        r = APIClient().post("/api/auth/register/", {**self.BODY, "role": "admin"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        u = User.objects.get(username="rajesh")
        self.assertEqual((u.role, u.is_active, u.phone), ("owner", True, "+919876543210"))
        second = dict(self.BODY, username="other", email="other.kumar@gmail.com")
        self.assertEqual(APIClient().post("/api/auth/register/", second, format="json").status_code, 403)

    def test_first_owner_can_sign_up_then_it_closes(self):
        from accounts.models import User
        User.objects.filter(role="owner").delete()
        c = APIClient()
        self.assertFalse(c.get("/api/auth/setup/").json()["ownerExists"])
        self.assertEqual(c.post("/api/auth/register-owner/", self.BODY, format="json").status_code, 201)
        u = User.objects.get(username="rajesh")
        self.assertEqual((u.role, u.is_active), ("owner", True))
        self.assertTrue(c.get("/api/auth/setup/").json()["ownerExists"])
        second = dict(self.BODY, username="other", email="other.kumar@gmail.com")
        self.assertEqual(c.post("/api/auth/register-owner/", second, format="json").status_code, 403)
        self.assertEqual(c.post("/api/auth/login/", {"username": "rajesh", "password": "Strong@2026"}, format="json").status_code, 200)

    def test_owner_registration_rejects_more_than_10_phone_digits(self):
        User.objects.filter(role="owner").delete()
        response = APIClient().post(
            "/api/auth/register-owner/",
            {**self.BODY, "phone": "98765432101"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("cannot exceed 10 digits", str(response.data["phone"]))

    def test_owner_registration_accepts_email_based_on_format_only(self):
        User.objects.filter(role="owner").delete()
        response = APIClient().post(
            "/api/auth/register-owner/",
            {**self.BODY, "email": "customer@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)

    def test_owner_registration_rejects_invalid_email_format(self):
        User.objects.filter(role="owner").delete()
        response = APIClient().post(
            "/api/auth/register-owner/",
            {**self.BODY, "email": "not-an-email"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("valid format", str(response.data["email"]))
