from decimal import Decimal

from django.core.management import call_command
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from .models import Bill, MenuItem, Payment, Table


class BillingFlowTests(APITestCase):
    def setUp(self):
        call_command("seed_menu", verbosity=0)
        Table.objects.bulk_create([Table(number=n, seats=4) for n in range(1, 11)])
        for role in ("waiter", "kitchen", "cashier", "manager"):
            User.objects.create_user(username=role, password=f"{role.title()}@123", first_name=role.title(), role=role)
        self.paneer_id = MenuItem.objects.get(name="Paneer Tikka").pk
        self.biryani_id = MenuItem.objects.get(name="Chicken Biryani").pk

    def as_(self, role):
        c = APIClient()
        c.force_authenticate(User.objects.get(username=role))
        return c

    def make_order(self, role="cashier", table=4):
        r = self.as_(role).post("/api/orders/", {"table": table, "items": [{"menuItem": self.paneer_id, "qty": 2}, {"menuItem": self.biryani_id, "qty": 1}]}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    def accept(self, order):
        r = self.as_("kitchen").post(f"/api/orders/{order['id']}/status/", {"status": "accepted"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        return r.data

    def test_bill_maths(self):
        o = self.make_order()
        b = self.as_("cashier").get(f"/api/bills/{o['bill']['id']}/").data
        # 2*220 + 280 = 720 ; service 5% = 36 ; subtotal 756 ; item GST 5% = 36 ; total 792
        self.assertEqual((b["itemsTotal"], b["serviceCharge"], b["subtotal"], b["tax"], b["total"]), ("720.00", "36.00", "756.00", "36.00", "792.00"))
        self.assertEqual((b["taxPct"], b["effectiveTaxPct"]), (5.0, 5.0))
        self.assertEqual(b["gstRates"], [{"gstPct": 5.0, "taxable": "720.00", "tax": "36.00"}])

    def test_mixed_gst_rates_show_amount_and_effective_percentage(self):
        MenuItem.objects.filter(pk=self.biryani_id).update(gst_pct=Decimal("18"))
        o = self.make_order()
        first, second = o["items"]
        self.assertEqual((first["lineSubtotal"], first["gstAmount"], first["lineTotal"]), (440.0, 22.0, 462.0))
        self.assertEqual((second["gstPct"], second["lineSubtotal"], second["gstAmount"], second["lineTotal"]), (18.0, 280.0, 50.4, 330.4))
        b = self.as_("cashier").get(f"/api/bills/{o['bill']['id']}/").data
        self.assertEqual((b["itemsTotal"], b["tax"], b["total"]), ("720.00", "72.40", "828.40"))
        self.assertEqual((b["taxPct"], b["effectiveTaxPct"]), (10.06, 10.06))
        self.assertEqual(b["gstRates"], [
            {"gstPct": 5.0, "taxable": "440.00", "tax": "22.00"},
            {"gstPct": 18.0, "taxable": "280.00", "tax": "50.40"},
        ])
        table = next(t for t in self.as_("waiter").get("/api/tables/").data if t["number"] == 4)
        self.assertEqual((table["order"]["subtotal"], table["order"]["gst"], table["order"]["gstPct"], table["order"]["total"]), (720.0, 72.4, 10.06, 792.4))

    def test_order_keeps_its_gst_snapshot_after_menu_edit(self):
        o = self.make_order()
        MenuItem.objects.filter(pk=self.paneer_id).update(gst_pct=Decimal("12"))
        b = self.as_("cashier").get(f"/api/bills/{o['bill']['id']}/").data
        self.assertEqual((b["order"]["items"][0]["gstPct"], b["tax"], b["taxPct"]), (5.0, "36.00", 5.0))

    def test_zero_gst_item_is_calculated_as_zero(self):
        MenuItem.objects.filter(pk=self.biryani_id).update(gst_pct=Decimal("0"))
        o = self.make_order()
        b = self.as_("cashier").get(f"/api/bills/{o['bill']['id']}/").data
        self.assertEqual((b["order"]["items"][1]["gstAmount"], b["tax"], b["total"]), (0.0, "22.00", "778.00"))
        self.assertEqual(b["gstRates"][0], {"gstPct": 0.0, "taxable": "280.00", "tax": "0.00"})

    def test_add_items_and_quantities(self):
        o = self.make_order()
        c = self.as_("cashier")
        coffee_id = MenuItem.objects.get(name="Filter Coffee").pk
        r = c.put(f"/api/orders/{o['id']}/items/", {"items": [{"menuItem": self.paneer_id, "qty": 3}, {"menuItem": coffee_id, "qty": 2}]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual({i["name"]: i["qty"] for i in r.data["items"]}, {"Paneer Tikka": 3, "Filter Coffee": 2})
        self.assertEqual(c.put(f"/api/orders/{o['id']}/items/", {"items": [{"menuItem": self.paneer_id, "qty": 99}]}, format="json").status_code, 400)
        self.assertEqual(c.put(f"/api/orders/{o['id']}/items/", {"items": []}, format="json").status_code, 400)

    def test_one_open_order_per_table(self):
        self.make_order()
        r = self.as_("waiter").post("/api/orders/", {"table": 4, "items": [{"menuItem": self.paneer_id, "qty": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)

    def pay(self, bill_id, payments, **kw):
        return self.as_("cashier").post(f"/api/bills/{bill_id}/pay/", {"payments": payments, **kw}, format="json")

    def test_payment_blocked_until_kitchen_accepts(self):
        o = self.make_order()
        bid = o["bill"]["id"]
        total = self.as_("cashier").get(f"/api/bills/{bid}/").data["total"]
        r = self.pay(bid, [{"method": "cash", "amount": total}])
        self.assertEqual(r.status_code, 400)
        self.assertIn("kitchen", str(r.data).lower())
        self.assertEqual(self.pay(bid, [{"method": "cash", "amount": "50"}], draft=True).status_code, 400)
        self.assertEqual(Bill.objects.get(pk=bid).status, "open")
        self.accept(o)
        self.assertEqual(self.pay(bid, [{"method": "cash", "amount": total}]).status_code, 200)

    def test_adding_items_locks_payment_again(self):
        o = self.make_order()
        self.accept(o)
        r = self.as_("cashier").put(
            f"/api/orders/{o['id']}/items/",
            {"items": [{"menuItem": self.paneer_id, "qty": 3}, {"menuItem": self.biryani_id, "qty": 1}]},
            format="json",
        )
        self.assertEqual((r.status_code, r.data.get("status")), (200, "new"), r.data)
        self.assertEqual(self.pay(o["bill"]["id"], [{"method": "cash", "amount": "100"}]).status_code, 400)
        self.accept(o)
        self.assertEqual(self.pay(o["bill"]["id"], [{"method": "cash", "amount": "100"}]).status_code, 200)

    def test_new_round_returns_to_kitchen_from_preparing(self):
        o = self.make_order()
        self.accept(o)
        self.as_("kitchen").post(f"/api/orders/{o['id']}/status/", {"status": "preparing"}, format="json")
        r = self.as_("cashier").put(
            f"/api/orders/{o['id']}/items/",
            {"items": [{"menuItem": self.paneer_id, "qty": 3}, {"menuItem": self.biryani_id, "qty": 1}]},
            format="json",
        )
        self.assertEqual((r.status_code, r.data.get("status")), (200, "new"), r.data)
        self.assertEqual(self.pay(o["bill"]["id"], [{"method": "cash", "amount": "100"}]).status_code, 400)
        self.accept(o)
        self.assertEqual(self.pay(o["bill"]["id"], [{"method": "cash", "amount": "100"}]).status_code, 200)

    def test_split_payment_cash_plus_upi(self):
        o = self.make_order()
        self.accept(o)
        bid = o["bill"]["id"]
        # wrong total is refused, nothing is saved
        r = self.pay(bid, [{"method": "cash", "amount": 500}, {"method": "upi", "amount": 300, "reference": "U1"}])
        self.assertEqual(r.status_code, 400)
        self.assertEqual(Bill.objects.get(pk=bid).status, "open")
        # UPI without a reference is still accepted
        r = self.pay(bid, [{"method": "cash", "amount": 500}, {"method": "upi", "amount": "292.00"}], draft=True)
        self.assertEqual(r.status_code, 200, r.data)
        r = self.pay(bid, [{"method": "cash", "amount": 500}, {"method": "upi", "amount": "292.00", "reference": "UPI-1"}], note="split")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual((r.data["status"], r.data["remaining"], r.data["order"]["status"]), ("paid", "0.00", "paid"))
        self.assertEqual(len(r.data["payments"]), 2)
        # cannot pay twice
        self.assertEqual(self.pay(bid, [{"method": "cash", "amount": "792.00"}]).status_code, 400)

    def test_draft_does_not_close_bill(self):
        o = self.make_order()
        self.accept(o)
        bid = o["bill"]["id"]
        r = self.pay(bid, [{"method": "cash", "amount": 300}], draft=True)
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.data["status"], r.data["draft"][0]["amount"], r.data["paid"]), ("open", "300.00", "0.00"))
        # saving a draft again replaces the old one
        r = self.pay(bid, [{"method": "cash", "amount": 100}], draft=True)
        self.assertEqual(Payment.objects.filter(bill_id=bid, is_draft=True).count(), 1)

    def cancel(self, bid, who="manager", code="Manager@123", reason="Duplicate charge detected"):
        return self.as_("cashier").post(f"/api/bills/{bid}/cancel/", {"authorizedBy": who, "authorizationCode": code, "reason": reason}, format="json")

    def test_cancel_needs_manager_authorization(self):
        bid = self.make_order()["bill"]["id"]
        self.assertEqual(self.cancel(bid, code="wrong").status_code, 400)
        self.assertEqual(self.cancel(bid, who="waiter", code="Waiter@123").status_code, 400)  # not a manager
        self.assertEqual(self.cancel(bid, reason="x").status_code, 400)
        self.assertEqual(Bill.objects.get(pk=bid).status, "open")

    def test_cancel_paid_bill_creates_reversal_and_keeps_history(self):
        o = self.make_order()
        self.accept(o)
        bid = o["bill"]["id"]
        self.pay(bid, [{"method": "cash", "amount": 500}, {"method": "upi", "amount": "292.00", "reference": "U"}])
        r = self.cancel(bid)
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual((r.data["status"], r.data["refundable"], r.data["order"]["status"]), ("cancelled", "792.00", "cancelled"))
        net = sum(p.amount for p in Payment.objects.filter(bill_id=bid))
        self.assertEqual(net, Decimal("0"))                                   # reversal rows cancel the money out
        self.assertEqual(Payment.objects.filter(bill_id=bid, is_reversal=True).count(), 2)
        self.assertEqual(r.data["audit"][0]["action"], "bill_cancelled")
        self.assertEqual(r.data["audit"][0]["authorizedBy"], "Manager")
        self.assertEqual(self.cancel(bid).status_code, 400)                   # not twice
        self.assertEqual(self.pay(bid, [{"method": "cash", "amount": "792.00"}]).status_code, 400)  # no payment on a cancelled bill
        # bill is still listed
        self.assertEqual(len(self.as_("cashier").get("/api/bills/?status=cancelled").data), 1)
        # table is free again
        self.assertEqual(self.as_("waiter").post("/api/orders/", {"table": 4, "items": [{"menuItem": self.paneer_id, "qty": 1}]}, format="json").status_code, 201)

    def test_summary_is_net_of_reversals(self):
        oa = self.make_order(table=1)
        ob = self.make_order(table=2)
        self.accept(oa)
        self.accept(ob)
        a, b = oa["bill"]["id"], ob["bill"]["id"]
        self.pay(a, [{"method": "cash", "amount": "792.00"}])
        self.pay(b, [{"method": "cash", "amount": "792.00"}])
        self.cancel(b)
        s = self.as_("cashier").get("/api/bills/summary/").data
        self.assertEqual((s["collected"], s["paidToday"], s["cancelledToday"]), ("792.00", 1, 1))

    def test_roles(self):
        o = self.make_order()
        self.assertEqual(self.as_("waiter").get("/api/bills/").status_code, 403)
        self.assertEqual(self.as_("kitchen").post(f"/api/orders/{o['id']}/status/", {"status": "preparing"}, format="json").status_code, 200)
        self.assertEqual(self.as_("kitchen").post(f"/api/orders/{o['id']}/status/", {"status": "served"}, format="json").status_code, 400)
        self.assertEqual(self.as_("cashier").post(f"/api/orders/{o['id']}/status/", {"status": "ready"}, format="json").status_code, 403)
        self.assertEqual(APIClient().get("/api/menu/").status_code, 401)