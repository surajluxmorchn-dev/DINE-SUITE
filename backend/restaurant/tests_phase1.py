from datetime import timedelta

from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from .models import MenuItem, Notification, Order, Table
from .views_floor import parse_reserved_at


class FloorAndKitchenTests(APITestCase):
    def setUp(self):
        call_command("seed_menu", verbosity=0)
        Table.objects.bulk_create([Table(number=n, seats=4) for n in range(1, 11)])
        for role in ("waiter", "kitchen", "cashier", "manager"):
            User.objects.create_user(username=role, password=f"{role.title()}@123", first_name=role.title(), role=role)

    def as_(self, role):
        c = APIClient()
        c.force_authenticate(User.objects.get(username=role))
        return c

    def order(self, table=3, **extra):
        body = {"table": table, "items": [{"menuItem": 1, "qty": 1, "note": "less spicy"}, {"menuItem": 14, "qty": 2}], **extra}
        r = self.as_("waiter").post("/api/orders/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    def test_variant_and_addon_price(self):
        latte = MenuItem.objects.get(name="Iced Latte")
        r = self.as_("waiter").post("/api/orders/", {"table": 2, "items": [
            {"menuItem": latte.id, "qty": 1, "variant": "Large", "addons": ["Oat Milk"], "note": "no sugar"}]}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        it = r.data["items"][0]
        self.assertEqual((it["price"], it["variant"], it["note"]), (350.0, "Large", "no sugar"))  # 250 + 60 + 40

    def test_table_status_follows_the_order(self):
        o = self.order(table=3)
        t = {x["number"]: x for x in self.as_("waiter").get("/api/tables/").data}
        self.assertEqual(t[3]["status"], "occupied")
        self.as_("waiter").post(f"/api/orders/{o['id']}/request-bill/", {"note": "ready to pay"}, format="json")
        t = {x["number"]: x for x in self.as_("waiter").get("/api/tables/").data}
        self.assertEqual(t[3]["status"], "billing_pending")
        self.assertTrue(Notification.objects.filter(role="cashier", kind="bill_request").exists())

    def test_dine_in_guests_are_limited_to_table_capacity_plus_one(self):
        waiter = self.as_("waiter")
        item = MenuItem.objects.get(name="Paneer Tikka")
        allowed = waiter.post("/api/orders/", {
            "table": 1,
            "guests": 5,
            "items": [{"menuItem": item.pk, "qty": 1}],
        }, format="json")
        self.assertEqual(allowed.status_code, 201, allowed.data)
        self.assertEqual(allowed.data["guests"], 5)

        rejected = waiter.post("/api/orders/", {
            "table": 2,
            "guests": 6,
            "items": [{"menuItem": item.pk, "qty": 1}],
        }, format="json")
        self.assertEqual(rejected.status_code, 400, rejected.data)
        self.assertIn("guests", rejected.data)

        excessive = waiter.post("/api/orders/", {
            "table": 3,
            "guests": 50,
            "items": [{"menuItem": item.pk, "qty": 1}],
        }, format="json")
        self.assertEqual(excessive.status_code, 400, excessive.data)
        self.assertIn("guests", excessive.data)

    def test_reservation_party_size_is_limited_to_table_capacity_plus_one(self):
        waiter = self.as_("waiter")
        reserved_at = (timezone.localtime() + timedelta(days=1)).replace(
            hour=19,
            minute=30,
            second=0,
            microsecond=0,
        ).strftime("%Y-%m-%dT%H:%M")
        allowed = waiter.post("/api/tables/1/status/", {
            "status": "reserved",
            "reservedFor": "Bala",
            "reservedAt": reserved_at,
            "partySize": 5,
        }, format="json")
        self.assertEqual(allowed.status_code, 200, allowed.data)
        table = next(row for row in waiter.get("/api/tables/").data if row["number"] == 1)
        self.assertEqual(table["reservedAt"], reserved_at)

        rejected = waiter.post("/api/tables/2/status/", {
            "status": "reserved",
            "reservedFor": "Bala",
            "reservedAt": reserved_at,
            "partySize": 6,
        }, format="json")
        self.assertEqual(rejected.status_code, 400, rejected.data)
        self.assertIn("partySize", rejected.data)

        past = (timezone.localtime() - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
        rejected_past = waiter.post("/api/tables/3/status/", {
            "status": "reserved",
            "reservedFor": "Bala",
            "reservedAt": past,
            "partySize": 4,
        }, format="json")
        self.assertEqual(rejected_past.status_code, 400, rejected_past.data)
        self.assertIn("reservedAt", rejected_past.data)

    def test_legacy_reservation_times_parse_for_today(self):
        now_local = timezone.localtime()
        for value, expected_time in (("19:30", "19:30"), ("08:30 PM", "20:30")):
            with self.subTest(value=value):
                parsed = parse_reserved_at(value, now_local)
                self.assertEqual(parsed.strftime("%Y-%m-%dT%H:%M"), f"{now_local:%Y-%m-%d}T{expected_time}")

    def test_kitchen_flow_notifies_waiter(self):
        o = self.order()
        k = self.as_("kitchen")
        self.assertEqual(k.post(f"/api/orders/{o['id']}/status/", {"status": "accepted"}, format="json").data["status"], "accepted")
        self.assertEqual(k.post(f"/api/orders/{o['id']}/status/", {"status": "preparing"}, format="json").data["status"], "preparing")
        r = k.post(f"/api/orders/{o['id']}/status/", {"status": "ready"}, format="json")
        self.assertEqual(r.data["status"], "ready")
        self.assertTrue(Notification.objects.filter(user__username="waiter", kind="ready").exists())
        self.assertEqual(self.as_("waiter").post(f"/api/orders/{o['id']}/serve/", {}, format="json").data["status"], "served")

    def test_waiter_cannot_cook(self):
        o = self.order()
        self.assertEqual(self.as_("waiter").post(f"/api/orders/{o['id']}/status/", {"status": "preparing"}, format="json").status_code, 403)

    def test_item_by_item(self):
        o = self.order()
        a, b = [i["lineId"] for i in o["items"]]
        k = self.as_("kitchen")
        k.post(f"/api/orders/{o['id']}/items/{a}/status/", {"status": "ready"}, format="json")
        self.assertEqual(Order.objects.get(pk=o["id"]).status, "preparing")  # one item is still pending
        r = k.post(f"/api/orders/{o['id']}/items/{b}/status/", {"status": "ready"}, format="json")
        self.assertEqual(r.data["status"], "ready")

    def test_transfer_and_combine(self):
        o = self.order(table=3)
        w = self.as_("waiter")
        self.assertEqual(w.post(f"/api/orders/{o['id']}/transfer/", {"toTable": 3}, format="json").status_code, 400)
        r = w.post(f"/api/orders/{o['id']}/transfer/", {"toTable": 5, "reason": "bigger window table"}, format="json")
        self.assertEqual((r.status_code, r.data["table"]), (200, 5))
        r = w.post(f"/api/orders/{o['id']}/combine/", {"tables": [6]}, format="json")
        self.assertEqual(r.data["combinedWith"], [6])
        # combined table cannot take a new order
        self.assertEqual(w.post("/api/orders/", {"table": 6, "items": [{"menuItem": 1, "qty": 1}]}, format="json").status_code, 400)

    def test_draft_is_hidden_from_kitchen_until_sent(self):
        r = self.as_("waiter").post("/api/orders/", {"table": 4, "draft": True, "items": [{"menuItem": 1, "qty": 1}]}, format="json")
        self.assertEqual((r.status_code, r.data["status"], r.data["bill"]), (201, "draft", None))
        self.assertEqual(self.as_("kitchen").get("/api/orders/").data, [])
        r = self.as_("waiter").post(f"/api/orders/{r.data['id']}/send/")
        self.assertEqual((r.data["status"], r.data["bill"] is not None), ("new", True))
        self.assertEqual(len(self.as_("kitchen").get("/api/orders/").data), 1)

    def test_takeaway_and_delivery(self):
        w = self.as_("waiter")
        r = w.post("/api/orders/", {"orderType": "takeaway", "items": [{"menuItem": 1, "qty": 1}]}, format="json")
        self.assertEqual((r.status_code, r.data["table"], r.data["label"]), (201, None, "Takeaway"))
        r = w.post("/api/orders/", {"orderType": "delivery", "items": [{"menuItem": 1, "qty": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_unavailable_item_is_refused_and_waiters_told(self):
        self.as_("kitchen").post("/api/menu/1/availability/", {"available": False, "reason": "Out of stock"}, format="json")
        r = self.as_("waiter").post("/api/orders/", {"table": 2, "items": [{"menuItem": 1, "qty": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertTrue(Notification.objects.filter(role="waiter", kind="unavailable").exists())

    def test_paying_marks_table_cleaning(self):
        o = self.order(table=7)
        self.as_("kitchen").post(f"/api/orders/{o['id']}/status/", {"status": "accepted"}, format="json")
        bid = o["bill"]["id"]
        total = self.as_("cashier").get(f"/api/bills/{bid}/").data["total"]
        r = self.as_("cashier").post(f"/api/bills/{bid}/pay/", {"payments": [{"method": "cash", "amount": total}]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(Table.objects.get(number=7).status, "cleaning")
        self.assertEqual(self.as_("waiter").post("/api/tables/7/status/", {"status": "available"}, format="json").status_code, 200)

    def test_table_cleans_up_after_the_final_instalment(self):
        o = self.order(table=8)
        self.as_("kitchen").post(f"/api/orders/{o['id']}/status/", {"status": "accepted"}, format="json")
        bid = o["bill"]["id"]
        c = self.as_("cashier")
        first = c.post(f"/api/bills/{bid}/pay/", {"payments": [{"method": "cash", "amount": "100"}]}, format="json")
        self.assertEqual(first.data["status"], "open", first.data)
        self.assertNotEqual(Table.objects.get(number=8).status, "cleaning")
        second = c.post(f"/api/bills/{bid}/pay/", {"payments": [{"method": "cash", "amount": first.data["remaining"]}]}, format="json")
        self.assertEqual((second.data["status"], second.data["remaining"]), ("paid", "0.00"), second.data)
        self.assertEqual(Table.objects.get(number=8).status, "cleaning")

    def test_item_ready_accepts_the_ticket_for_payment(self):
        o = self.order(table=6)
        bid = o["bill"]["id"]
        total = self.as_("cashier").get(f"/api/bills/{bid}/").data["total"]
        for item in o["items"]:
            r = self.as_("kitchen").post(f"/api/orders/{o['id']}/items/{item['lineId']}/status/", {"status": "ready"}, format="json")
            self.assertEqual(r.status_code, 200, r.data)
        r = self.as_("cashier").post(f"/api/bills/{bid}/pay/", {"payments": [{"method": "cash", "amount": total}]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)

    def test_notifications_read(self):
        self.order()
        k = self.as_("kitchen")
        d = k.get("/api/notifications/").data
        self.assertEqual(d["unread"], 1)
        k.post("/api/notifications/", {}, format="json")
        self.assertEqual(k.get("/api/notifications/").data["unread"], 0)
