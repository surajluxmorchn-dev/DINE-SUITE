"""Reports: sales, dishes, payments, kitchen speed, live dashboard and CSV export. Read-only."""
import csv
from collections import defaultdict
from datetime import date as Date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import role_required
from inventory.models import StockItem
from restaurant.models import Bill, Order, OrderItem, Payment
from restaurant.services import RUNNING, occupancy
from staffing.models import Attendance, Shift
from staffing.services import auto_clock_out_expired

ADMINS = ("manager", "owner")
ZERO = Decimal("0")
MAX_DAYS = 92


def waiter_name(order):
    """Waiter perillathu (QR/self orders) crash aagakoodathu — safe fallback."""
    user = getattr(order, "waiter", None)
    if user is None:
        return "Self / QR"
    return getattr(user, "first_name", "") or getattr(user, "username", "") or "Staff"


# ---------------------------------------------------------------- ranges
def aware(d, end=False):
    return timezone.make_aware(datetime.combine(d + timedelta(days=1) if end else d, time.min))


def parse_range(params):
    today = timezone.localdate()
    key = params.get("range", "7d")
    if key == "today":
        s = e = today
    elif key == "yesterday":
        s = e = today - timedelta(days=1)
    elif key == "30d":
        s, e = today - timedelta(days=29), today
    elif key == "custom":
        try:
            s, e = Date.fromisoformat(params.get("from", "")), Date.fromisoformat(params.get("to", ""))
        except ValueError:
            raise ValidationError({"detail": "Choose a from and to date"})
    else:
        s, e = today - timedelta(days=6), today
    if e < s:
        raise ValidationError({"detail": "The end date is before the start date"})
    if (e - s).days >= MAX_DAYS:
        raise ValidationError({"detail": f"Choose a range of up to {MAX_DAYS} days"})
    return s, e


def f(x):
    return float(Decimal(x).quantize(Decimal("0.01")))


def pct_change(now, before):
    return None if not before else round((now - before) / before * 100, 1)


# ---------------------------------------------------------------- numbers
def paid_bills(s, e):
    return list(Bill.objects.filter(status="paid", paid_at__gte=aware(s), paid_at__lt=aware(e, True))
                .select_related("order", "order__waiter").prefetch_related("order__items__menu_item"))


def revenue_of(s, e):
    bills = Bill.objects.filter(status="paid", paid_at__gte=aware(s), paid_at__lt=aware(e, True)).select_related("order").prefetch_related("order__items")
    return sum((b.total for b in bills), ZERO)


def manager_shift_period(shift):
    if shift.end <= shift.start:
        return "night"
    hour = shift.start.hour
    if 5 <= hour < 12:
        return "morning"
    if 12 <= hour < 17:
        return "afternoon"
    if 17 <= hour < 22:
        return "evening"
    return "night"


def manager_shift_windows(period, s, e):
    windows = []
    shifts = Shift.objects.filter(
        user__role="manager",
        date__range=(s, e),
    ).select_related("user").order_by("date", "start")
    seen = set()
    for shift in shifts:
        shift_kind = manager_shift_period(shift)
        if period == "both":
            if shift_kind == "morning" and shift.date <= s:
                continue
            if shift_kind == "night" and shift.date >= e:
                continue
            if shift_kind not in ("morning", "night"):
                continue
        elif shift_kind != period:
            continue
        start = timezone.make_aware(datetime.combine(shift.date, shift.start))
        end_date = shift.date + timedelta(days=1) if shift.end <= shift.start else shift.date
        end = timezone.make_aware(datetime.combine(end_date, shift.end))
        key = (start, end, shift.date)
        if key not in seen:
            windows.append((start, end, shift.date))
            seen.add(key)
    return windows


def bills_in_windows(windows):
    if not windows:
        return []
    query = Q()
    for start, end, _ in windows:
        query |= Q(order__created_at__gte=start, order__created_at__lt=end)
    return list(
        Bill.objects.filter(status="paid").filter(query)
        .select_related("order", "order__waiter")
        .prefetch_related("order__items__menu_item")
        .order_by("-order__created_at")
    )


def window_query(field, windows):
    if not windows:
        return Q(pk__in=[])
    query = Q()
    for start, end, _ in windows:
        query |= Q(**{f"{field}__gte": start, f"{field}__lt": end})
    return query


def shift_date_for(timestamp, windows):
    for start, end, shift_date in windows:
        if start <= timestamp < end:
            return shift_date
    return timezone.localtime(timestamp).date()


def shift_hours(windows):
    hours = set()
    for start, end, _ in windows:
        current = start
        while current < end:
            hours.add(timezone.localtime(current).hour)
            current += timedelta(hours=1)
    if not hours:
        return []
    first_hour = timezone.localtime(windows[0][0]).hour
    return sorted(hours, key=lambda hour: (hour - first_hour) % 24)


def summary(s, e, shift_period=None):
    windows = manager_shift_windows(shift_period, s, e) if shift_period else None
    bills = bills_in_windows(windows) if windows is not None else paid_bills(s, e)
    revenue = sum((b.total for b in bills), ZERO)
    days = [s + timedelta(days=i) for i in range((e - s).days + 1)]
    daily = {d: [ZERO, 0] for d in days}
    hourly = {h: [ZERO, 0] for h in range(24)}
    types, waiters = defaultdict(lambda: [ZERO, 0]), defaultdict(lambda: [ZERO, 0])
    dishes, cats = defaultdict(lambda: [0, ZERO]), defaultdict(lambda: [0, ZERO])
    for b in bills:
        bill_time = b.order.created_at if windows is not None else b.paid_at
        t, when = b.total, timezone.localtime(bill_time)
        day = shift_date_for(bill_time, windows) if windows is not None else when.date()
        daily[day][0] += t
        daily[day][1] += 1
        hourly[when.hour][0] += t
        hourly[when.hour][1] += 1
        types[b.order.order_type][0] += t
        types[b.order.order_type][1] += 1
        w = waiter_name(b.order)
        waiters[w][0] += t
        waiters[w][1] += 1
        for i in b.order.items.all():
            dishes[i.name][0] += i.qty
            dishes[i.name][1] += i.line_total
            c = i.menu_item.category
            cats[c][0] += i.qty
            cats[c][1] += i.line_total

    cancelled_query = (
        window_query("cancelled_at", windows)
        if windows is not None
        else Q(cancelled_at__gte=aware(s), cancelled_at__lt=aware(e, True))
    )
    cancelled = list(Bill.objects.filter(status="cancelled").filter(cancelled_query)
                     .select_related("order").prefetch_related("order__items"))
    by = {"cash": ZERO, "upi": ZERO, "card": ZERO, "zomato": ZERO, "swiggy": ZERO}
    payment_query = (
        Q(bill_id__in=[bill.pk for bill in bills])
        if windows is not None
        else Q(created_at__gte=aware(s), created_at__lt=aware(e, True))
    )
    for p in Payment.objects.filter(is_draft=False).filter(payment_query):
        by[p.method] += p.amount  # reversal rows are negative, so this is net

    # kitchen speed
    item_query = (
        window_query("ready_at", windows)
        if windows is not None
        else Q(ready_at__gte=aware(s), ready_at__lt=aware(e, True))
    )
    items = list(OrderItem.objects.filter(item_query, started_at__isnull=False)[:5000])
    mins = [(i.ready_at - i.started_at).total_seconds() / 60 for i in items]
    on_time = sum(1 for i, m in zip(items, mins) if m <= i.target_min)

    n = len(bills)
    length = (e - s).days + 1
    if windows is None:
        prev = revenue_of(s - timedelta(days=length), s - timedelta(days=1))
    else:
        previous_windows = manager_shift_windows(
            shift_period,
            s - timedelta(days=length),
            s - timedelta(days=1),
        )
        prev = sum((b.total for b in bills_in_windows(previous_windows)), ZERO)
    result = {
        "from": s.isoformat(), "to": e.isoformat(),
        "revenue": f(revenue), "orders": n, "avgBill": f(revenue / n) if n else 0,
        "tax": f(sum((b.tax for b in bills), ZERO)), "serviceCharge": f(sum((b.service_charge for b in bills), ZERO)),
        "discount": f(sum((b.discount for b in bills), ZERO)),
        "revenueChange": pct_change(revenue, prev), "previousRevenue": f(prev),
        "cancelled": {"count": len(cancelled), "amount": f(sum((b.total for b in cancelled), ZERO))},
        "daily": [{"date": d.isoformat(), "revenue": f(v[0]), "orders": v[1]} for d, v in daily.items()],
        "hourly": [{"hour": h, "revenue": f(v[0]), "orders": v[1]} for h, v in hourly.items()],
        "byType": [{"type": k, "revenue": f(v[0]), "orders": v[1]} for k, v in sorted(types.items(), key=lambda x: -x[1][0])],
        "byMethod": {k: f(v) for k, v in by.items()},
        "categories": [{"name": k, "qty": v[0], "revenue": f(v[1])} for k, v in sorted(cats.items(), key=lambda x: -x[1][1])],
        "topDishes": [{"name": k, "qty": v[0], "revenue": f(v[1])} for k, v in sorted(dishes.items(), key=lambda x: (-x[1][0], x[0]))[:10]],
        "waiters": [{"name": k, "orders": v[1], "revenue": f(v[0])} for k, v in sorted(waiters.items(), key=lambda x: -x[1][0])],
        "kitchen": {"items": len(items), "avgPrep": round(sum(mins) / len(mins), 1) if mins else 0,
                    "onTimePct": round(on_time / len(items) * 100) if items else None},
    }
    if windows is not None:
        result["shiftHours"] = shift_hours(windows)
        result["recent"] = [
            {
                "id": bill.order_id,
                "code": bill.order.code,
                "table": bill.order.table,
                "type": bill.order.order_type,
                "status": "paid",
                "waiter": waiter_name(bill.order),
                "total": f(bill.total),
                "at": int(bill.order.created_at.timestamp() * 1000),
            }
            for bill in bills[:6]
        ]
    return result


class SummaryView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        s, e = parse_range(request.query_params)
        shift_period = request.query_params.get("shift")
        if shift_period and shift_period not in ("morning", "night", "both"):
            raise ValidationError({"shift": "Choose morning, night, or both"})
        return Response(summary(s, e, shift_period=shift_period))


class DashboardView(APIView):
    """Owner / manager home: today vs yesterday, live floor, alerts, 7-day trend."""
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        auto_clock_out_expired()
        today = timezone.localdate()
        now = timezone.localtime()
        t, y = summary(today, today), summary(today - timedelta(days=1), today - timedelta(days=1))
        week = summary(today - timedelta(days=6), today)
        low = [i for i in StockItem.objects.filter(active=True) if i.low]
        open_att = Attendance.objects.filter(clock_out__isnull=True).count()
        on_shift = Shift.objects.filter(date=today).values("user").distinct().count()
        recent = Order.objects.exclude(status="draft").select_related("waiter", "bill").prefetch_related("items").order_by("-id")[:6]
        return Response({
            "today": t, "yesterday": {"revenue": y["revenue"], "orders": y["orders"]},
            "ordersChange": pct_change(t["orders"], y["orders"]),
            "week": {"daily": week["daily"], "categories": week["categories"], "topDishes": week["topDishes"], "revenue": week["revenue"]},
            "live": {
                "openOrders": Order.objects.filter(status__in=RUNNING).count(),
                "occupiedTables": len(occupancy()),
                "pendingBills": Bill.objects.filter(status="open", order__status__in=RUNNING).count(),
                "billRequests": Order.objects.filter(status__in=RUNNING, bill_requested=True).count(),
                "staffWorking": open_att, "staffOnShift": max(on_shift, open_att),
            },
            "alerts": {"lowStock": [{"name": i.name, "quantity": float(i.quantity), "unit": i.unit, "out": i.quantity <= 0} for i in low[:6]],
                       "lowStockCount": len(low)},
            "recent": [{"id": o.id, "code": o.code, "table": o.table, "type": o.order_type, "status": o.status, "waiter": waiter_name(o),
                        "total": f(sum((i.price * i.qty for i in o.items.all()), ZERO)), "at": int(o.created_at.timestamp() * 1000)} for o in recent],
            "asOf": now.isoformat(),
        })


def safe(v):
    """Stop spreadsheet formula injection: a cell that starts with = + - @ is shown as text."""
    s = str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s


class ExportView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        s, e = parse_range(request.query_params)
        kind = request.query_params.get("kind", "daily")
        r = HttpResponse(content_type="text/csv; charset=utf-8")
        r["Content-Disposition"] = f'attachment; filename="lux-cafe-{kind}-{s}-to-{e}.csv"'
        w = csv.writer(r)
        if kind == "bills":
            w.writerow(["Bill", "Order", "Paid at", "Type", "Table", "Server", "Items", "Service charge", "Tax", "Discount", "Total"])
            for b in paid_bills(s, e):
                o = b.order
                w.writerow([b.number, o.code, timezone.localtime(b.paid_at).strftime("%Y-%m-%d %H:%M"), o.order_type, o.table or "",
                            safe(waiter_name(o)), f(b.items_total), f(b.service_charge), f(b.tax), f(b.discount), f(b.total)])
        elif kind == "items":
            w.writerow(["Dish", "Quantity", "Revenue"])
            for d in summary(s, e)["topDishes"]:
                w.writerow([safe(d["name"]), d["qty"], d["revenue"]])
        else:
            w.writerow(["Date", "Orders", "Revenue"])
            for d in summary(s, e)["daily"]:
                w.writerow([d["date"], d["orders"], d["revenue"]])
        return r
