"""One command that fills the whole system with believable demo data for a client demo.

    python manage.py seed_demo            first time (skips history if bills already exist)
    python manage.py seed_demo --reset    wipe orders, bills, stock history, shifts, tasks and rebuild everything
"""
import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.utils import timezone

from inventory.models import StockItem, StockMovement
from restaurant.models import AuditEntry, Bill, MenuChange, Notification, Order, OrderEvent, OrderItem, Payment, Setting, Table
from staffing.models import Attendance, Shift, Task

User = get_user_model()

# username -> display name (only renamed while it still has the default name)
NAMES = {"owner": "Rajesh Kumar", "manager": "Meena Iyer", "admin": "Suresh", "waiter": "Arun", "kitchen": "Chef Murugan", "cashier": "Divya"}
EXTRA = [("waiter2", "Priya", "waiter"), ("waiter3", "Karthik", "waiter"), ("admin2", "Lakshmi", "admin")]
POPULAR = {"Chicken Biryani": 10, "Butter Naan": 8, "Filter Coffee": 8, "Paneer Tikka": 7, "Masala Dosa": 7, "Fresh Lime Soda": 6, "Paneer Butter Masala": 6,
           "Chicken 65": 5, "Gulab Jamun": 5, "Veg Meals": 5, "Ice Cream": 4, "Iced Latte": 3}
HOUR_WEIGHT = {8: 2, 9: 3, 10: 2, 11: 3, 12: 8, 13: 10, 14: 7, 15: 3, 16: 3, 17: 4, 18: 6, 19: 9, 20: 10, 21: 8, 22: 3}


class Command(BaseCommand):
    help = "Fill the system with demo users, menu, tables, stock, staff and 30 days of sales history"

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="delete orders, bills, stock history, shifts and tasks first")
        parser.add_argument("--days", type=int, default=30)

    def handle(self, *args, **o):
        self.rng = random.Random(2026)
        if o["reset"]:
            self.wipe()
        for cmd in ("seed_users", "seed_menu", "seed_tables", "seed_inventory", "seed_staff"):
            call_command(cmd, verbosity=0)
        self.people()
        cfg = Setting.get()
        if cfg.address == "":
            cfg.address, cfg.phone, cfg.gstin = "12, Temple Road, Mylapore, Chennai 600004", "044 2345 6789", "33ABCDE1234F1Z5"
            cfg.save()
        if Bill.objects.exists():
            self.stdout.write("Orders already exist, skipping sales history. Use --reset to rebuild it.")
        else:
            self.history(o["days"])
            self.live_floor()
        self.stock_history()
        self.staff_data()
        self.stdout.write(self.style.SUCCESS("Demo data ready. Logins: owner/Owner@123  manager/Manager@123  cashier/Cashier@123  waiter/Waiter@123  kitchen/Kitchen@123  admin/Admin@123"))

    # ------------------------------------------------------------------ wipe
    def wipe(self):
        for model in (AuditEntry, Payment, Bill, OrderEvent, Notification, Order, StockMovement, Attendance, Shift, Task, MenuChange):
            model.objects.all().delete()
        Table.objects.update(status="available", reserved_for="", reserved_at="", reservation_alerted=False)

    # ------------------------------------------------------------------ people
    def people(self):
        for username, name in NAMES.items():
            User.objects.filter(username=username, first_name__in=[username.title(), ""]).update(first_name=name)
        for username, name, role in EXTRA:
            if not User.objects.filter(username=username).exists():
                User.objects.create_user(username=username, password=f"{username.title()}@123", first_name=name, role=role)
        self.waiters = list(User.objects.filter(role="waiter", is_active=True))
        self.cashier = User.objects.get(username="cashier")
        self.manager = User.objects.get(username="manager")

    # ------------------------------------------------------------------ sales history
    def history(self, days):
        from restaurant.models import MenuItem
        menu = list(MenuItem.objects.filter(archived=False))
        weights = [POPULAR.get(m.name, 3) for m in menu]
        tables = list(Table.objects.values_list("number", flat=True)) or [1]
        now = timezone.localtime()
        today = now.date()
        made = 0
        for back in range(days, -1, -1):
            d = today - timedelta(days=back)
            growth = 1 + (days - back) * 0.012                    # business slowly grows
            base = 30 if d.weekday() >= 5 else (22 if d.weekday() == 4 else 16)
            count = int(base * growth * self.rng.uniform(0.8, 1.2))
            hours = list(HOUR_WEIGHT)
            for _ in range(count):
                h = self.rng.choices(hours, [HOUR_WEIGHT[x] for x in hours])[0]
                at = timezone.make_aware(datetime.combine(d, time(h, self.rng.randint(0, 59))))
                if at > now - timedelta(minutes=70):
                    continue                                       # no finished orders in the future
                self.order(at, menu, weights, tables)
                made += 1
        self.stdout.write(f"{made} paid / cancelled orders created")

    def order(self, at, menu, weights, tables):
        r = self.rng
        kind = r.choices(["dine_in", "takeaway", "delivery"], [78, 14, 8])[0]
        waiter = r.choice(self.waiters)
        o = Order.objects.create(table=r.choice(tables) if kind == "dine_in" else None, order_type=kind, waiter=waiter, status="paid",
                                 guests=r.randint(1, 5) if kind == "dine_in" else 1, created_at=at,
                                 customer_name=r.choice(["", "", "", "Mr. Sharma", "Anitha", "Vikram", "Mrs. Rao"]))
        accepted = at + timedelta(minutes=r.randint(1, 3))
        picks = {}
        for _ in range(r.randint(1, 5)):
            picks[r.choices(menu, weights)[0]] = r.randint(1, 3)
        items, ready = [], accepted
        for m, qty in picks.items():
            prep = max(2, int(m.prep_minutes * r.uniform(0.7, 1.45)))   # ~75% inside the target
            started = accepted + timedelta(minutes=r.randint(0, 3))
            done = started + timedelta(minutes=prep)
            ready = max(ready, done)
            items.append(OrderItem(order=o, menu_item=m, name=m.name, price=m.price, qty=qty, status="served", station=m.station,
                                   target_min=m.prep_minutes, started_at=started, ready_at=done, served_at=done + timedelta(minutes=2)))
        OrderItem.objects.bulk_create(items)
        Order.objects.filter(pk=o.pk).update(accepted_at=accepted, started_at=accepted, ready_at=ready, served_at=ready + timedelta(minutes=2))
        bill = Bill.objects.create(order=o, created_at=ready + timedelta(minutes=3))
        if r.random() < 0.04:
            bill.discount = Decimal(r.choice([20, 50, 100]))
            bill.save(update_fields=["discount"])
        paid_at = bill.created_at + timedelta(minutes=r.randint(10, 40))
        total = bill.total
        if r.random() < 0.03:                                       # a cancelled bill (reversal + audit)
            self.cancel(bill, o, total, paid_at)
            return
        method = r.choices(["cash", "upi", "card", "split"], [32, 42, 16, 10])[0]
        if method == "split":
            cash = (total * Decimal(r.choice(["0.3", "0.5", "0.6"]))).quantize(Decimal("1"))
            rows = [("cash", cash, ""), ("upi", total - cash, f"UPI{r.randint(100000, 999999)}")]
        else:
            rows = [(method, total, f"UPI{r.randint(100000, 999999)}" if method == "upi" else "")]
        Payment.objects.bulk_create([Payment(bill=bill, method=m, amount=a, reference=ref, received_by=self.cashier, created_at=paid_at) for m, a, ref in rows])
        Bill.objects.filter(pk=bill.pk).update(status="paid", paid_at=paid_at)
        AuditEntry.objects.create(bill=bill, action="payment_recorded", actor=self.cashier, amount=total, created_at=paid_at,
                                  reason=" + ".join(f"{m.upper()} {a:.2f}" for m, a, _ in rows))

    def cancel(self, bill, order, total, at):
        paid = self.rng.random() < 0.6
        if paid:
            Payment.objects.create(bill=bill, method="cash", amount=total, received_by=self.cashier, created_at=at)
            Payment.objects.create(bill=bill, method="cash", amount=-total, is_reversal=True, received_by=self.cashier, created_at=at + timedelta(minutes=8))
        Bill.objects.filter(pk=bill.pk).update(status="cancelled", cancelled_at=at + timedelta(minutes=8))
        Order.objects.filter(pk=order.pk).update(status="cancelled")
        AuditEntry.objects.create(bill=bill, action="bill_cancelled", actor=self.cashier, authorized_by=self.manager, amount=total if paid else 0,
                                  reason=self.rng.choice(["Duplicate charge detected during reconciliation.", "Customer left before the food arrived.", "Wrong table billed."]),
                                  refund_method="Original payment method" if paid else "", created_at=at + timedelta(minutes=8))

    # ------------------------------------------------------------------ today's live floor
    def live_floor(self):
        from restaurant.models import MenuItem
        by = {m.name: m for m in MenuItem.objects.all()}
        now = timezone.now()
        w = self.waiters

        def live(table, status, mins_ago, lines, waiter, bill_req=False, guests=2, item_status="pending"):
            at = now - timedelta(minutes=mins_ago)
            o = Order.objects.create(table=table, waiter=waiter, status=status, guests=guests, created_at=at, bill_requested=bill_req,
                                     bill_requested_at=now - timedelta(minutes=2) if bill_req else None,
                                     accepted_at=at + timedelta(minutes=1) if status != "new" else None,
                                     started_at=at + timedelta(minutes=2) if status in ("preparing", "ready", "served") else None,
                                     ready_at=at + timedelta(minutes=14) if status in ("ready", "served") else None,
                                     served_at=at + timedelta(minutes=16) if status == "served" else None)
            for name, qty in lines:
                m = by[name]
                OrderItem.objects.create(order=o, menu_item=m, name=m.name, price=m.price, qty=qty, status=item_status, station=m.station, target_min=m.prep_minutes,
                                         started_at=at + timedelta(minutes=2) if item_status != "pending" else None,
                                         ready_at=at + timedelta(minutes=14) if item_status in ("ready", "served") else None,
                                         served_at=at + timedelta(minutes=16) if item_status == "served" else None)
            Bill.objects.create(order=o, created_at=at)
            OrderEvent.objects.create(order=o, action="placed", detail="Demo order", actor=waiter, created_at=at)
            return o

        live(4, "new", 1, [("Chicken Biryani", 2), ("Fresh Lime Soda", 2)], w[0], guests=2)
        live(2, "preparing", 9, [("Paneer Tikka", 1), ("Butter Naan", 4), ("Paneer Butter Masala", 1)], w[1 % len(w)], guests=4, item_status="preparing")
        live(5, "ready", 17, [("Masala Dosa", 2), ("Filter Coffee", 2)], w[0], guests=2, item_status="ready")
        live(7, "served", 38, [("Veg Meals", 2), ("Gulab Jamun", 2), ("Ice Cream", 1)], w[2 % len(w)], bill_req=True, guests=3, item_status="served")
        Table.objects.filter(number=9).update(status="reserved", reserved_for="Mr. Sharma (6 guests)", reserved_at="08:30 PM")
        Table.objects.filter(number=3).update(status="cleaning")
        Notification.objects.create(kind="bill_request", message="T7 is asking for the bill", role="cashier")
        Notification.objects.create(kind="ready", message="T5 order is ready to serve", role="waiter")

    # ------------------------------------------------------------------ stock + staff
    def stock_history(self):
        if StockMovement.objects.filter(kind__in=["out", "waste"]).exists():
            return
        kitchen = User.objects.get(username="kitchen")
        rng, now = self.rng, timezone.now()
        for item in StockItem.objects.all():
            bal = item.quantity
            for back in range(14, 0, -1):
                at = now - timedelta(days=back, hours=rng.randint(0, 6))
                if back % 5 == 0:
                    q = Decimal(rng.randint(8, 20))
                    bal += q
                    StockMovement.objects.create(item=item, kind="in", quantity=q, balance=bal, note="Morning delivery", supplier=item.supplier, cost=item.cost, user=self.manager, created_at=at)
                else:
                    q = Decimal(rng.randint(1, 5))
                    bal -= q
                    StockMovement.objects.create(item=item, kind="out", quantity=-q, balance=bal, note="Kitchen use", user=kitchen, created_at=at)
            StockMovement.objects.create(item=item, kind="waste", quantity=Decimal("-0.5"), balance=bal - Decimal("0.5"), note="Spoiled", user=kitchen, created_at=now - timedelta(days=2))
        low = list(StockItem.objects.filter(name__in=["Chicken", "Cooking Oil"]))
        for it in low:
            Notification.objects.create(kind="low_stock", message=f"{it.name} is low ({it.quantity.normalize():f} {it.unit} left)", role="manager")
            Notification.objects.create(kind="low_stock", message=f"{it.name} is low ({it.quantity.normalize():f} {it.unit} left)", role="owner")

    def staff_data(self):
        if Shift.objects.exists():
            return
        today = timezone.localdate()
        now = timezone.localtime()
        people = list(User.objects.filter(is_active=True, role__in=["admin", "waiter", "kitchen", "cashier", "manager"]))
        times = {"waiter": ("10:00", "18:00"), "kitchen": ("09:00", "17:00"), "cashier": ("11:00", "19:00"), "admin": ("08:00", "16:00"), "manager": ("09:00", "18:00")}
        for p in people:
            s, e = times[p.role]
            for back in range(-6, 8):                              # a week ahead and a week behind
                d = today + timedelta(days=back)
                if (p.pk + d.toordinal()) % 7 == 0:
                    continue                                       # weekly off
                st, en = time.fromisoformat(s), time.fromisoformat(e)
                Shift.objects.create(user=p, date=d, start=st, end=en)
                if d < today:
                    late = 12 if self.rng.random() < 0.12 else 0
                    cin = timezone.make_aware(datetime.combine(d, st)) + timedelta(minutes=late + self.rng.randint(-5, 3))
                    Attendance.objects.create(user=p, date=d, clock_in=cin, clock_out=timezone.make_aware(datetime.combine(d, en)) + timedelta(minutes=self.rng.randint(0, 20)), late_minutes=late)
                elif d == today and now.time() > st:
                    Attendance.objects.create(user=p, date=d, clock_in=timezone.make_aware(datetime.combine(d, st)) + timedelta(minutes=self.rng.randint(-4, 2)))
        staff = list(User.objects.filter(role="admin", is_active=True))
        from staffing.views import ensure_daily
        ensure_daily(today)
        for i, t in enumerate(Task.objects.filter(date=today)):
            if i % 3 == 0:
                Task.objects.filter(pk=t.pk).update(done=True, done_at=timezone.now())
        for who, title, pr in [(staff[0], "Deep clean the terrace tables before dinner", "high"), (staff[-1], "Count and stack the napkin boxes", "normal")]:
            Task.objects.create(title=title, assignee=who, assigned_by=self.manager, priority=pr, date=today)
