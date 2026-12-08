import re
from decimal import Decimal, InvalidOperation, ROUND_CEILING

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.permissions import role_required

from .models import AuditEntry, Bill, MenuItem, Order, OrderItem, Payment, Table, effective_gst_pct, gst_breakdown
from .services import CLOSED, free_tables, log, notify, occupancy, sync_status, table_label

User = get_user_model()
ORDER_ROLES = ("waiter", "cashier", "manager", "owner")
STAFF_ROLES = ("waiter", "kitchen", "cashier", "manager", "owner")
KITCHEN_ROLES = ("kitchen", "manager", "owner")
FLOOR_ROLES = ("waiter", "cashier", "manager", "owner")
BILL_ROLES = ("cashier", "manager", "owner")
ZERO = Decimal("0")
MAX_QTY = 20

# who may move a whole order from one status to the next
TRANSITIONS = {
    ("new", "accepted"): KITCHEN_ROLES,
    ("new", "preparing"): KITCHEN_ROLES,
    ("accepted", "preparing"): KITCHEN_ROLES,
    ("preparing", "ready"): KITCHEN_ROLES,
    ("ready", "served"): FLOOR_ROLES,
}


# ---------------------------------------------------------------- helpers
def money(v):
    return str(Decimal(v).quantize(Decimal("0.01")))


def to_money(v, field="amount"):
    try:
        d = Decimal(str(v)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        raise ValidationError({field: "Enter a valid amount"})
    if d < 0 or d > Decimal("10000000"):
        raise ValidationError({field: "Amount out of range"})
    return d


def clean_text(v, n):
    return str(v or "").strip()[:n].replace("<", "").replace(">", "")


def ms(dt):
    return int(dt.timestamp() * 1000) if dt else None


def item_json(i):
    return {
        "lineId": i.id, "id": i.menu_item_id, "name": i.name, "price": float(i.price), "qty": i.qty,
        "note": i.note, "variant": i.variant, "addons": i.addons, "status": i.status, "station": i.station,
        "targetMin": i.target_min, "gstPct": float(i.gst_pct), "lineSubtotal": float(i.line_total),
        "gstAmount": float(i.gst_amount), "lineTotal": float(i.line_total_with_gst),
        "startedAt": ms(i.started_at), "readyAt": ms(i.ready_at),
    }


def order_json(o, with_bill=True):
    items = list(o.items.all())
    subtotal = sum((i.line_total for i in items), ZERO)
    tax = sum((i.gst_amount for i in items), ZERO)
    rates = [
        {"gstPct": float(row["gstPct"]), "taxable": money(row["taxable"]), "tax": money(row["tax"])}
        for row in gst_breakdown(items)
    ]
    d = {
        "id": o.id, "code": o.code, "kot": o.kot, "table": o.table, "status": o.status,
        "orderType": o.order_type, "label": table_label(o),
        "waiter": o.waiter.username if o.waiter else "qr-order",
        "waiterName": o.waiter.first_name if o.waiter and o.waiter.first_name else ("QR Order" if not o.waiter else o.waiter.username),
        "guests": o.guests, "customerName": o.customer_name, "phone": o.customer_phone, "address": o.delivery_address,
        "notes": o.notes, "combinedWith": o.combined_with or [],
        "billRequested": o.bill_requested, "billNote": o.bill_note, "onHold": o.on_hold,
        "createdAt": ms(o.created_at), "acceptedAt": ms(o.accepted_at), "startedAt": ms(o.started_at),
        "readyAt": ms(o.ready_at), "servedAt": ms(o.served_at),
        "items": [item_json(i) for i in items],
        "itemsTotal": float(subtotal), "gst": float(tax), "gstPct": float(effective_gst_pct(subtotal, tax)),
        "gstRates": rates, "totalWithGst": float(subtotal + tax),
    }
    if with_bill:
        b = getattr(o, "bill", None)
        d["bill"] = {"id": b.id, "number": b.number, "status": b.status} if b else None
    return d


def bill_json(b, detail=False):
    payments = list(b.payments.all())
    recorded = [p for p in payments if not p.is_draft and not p.is_reversal]
    drafts = [p for p in payments if p.is_draft]
    paid = sum((p.amount for p in recorded), ZERO)
    total = b.total
    gst_rates = [
        {"gstPct": float(row["gstPct"]), "taxable": money(row["taxable"]), "tax": money(row["tax"])}
        for row in b.gst_rates
    ]
    d = {
        "id": b.id, "number": b.number, "status": b.status,
        "createdAt": b.created_at.isoformat(), "paidAt": b.paid_at.isoformat() if b.paid_at else None,
        "cancelledAt": b.cancelled_at.isoformat() if b.cancelled_at else None,
        "itemsTotal": money(b.items_total), "serviceCharge": money(b.service_charge),
        "subtotal": money(b.subtotal), "tax": money(b.tax), "taxPct": float(b.effective_gst_pct),
        "effectiveTaxPct": float(b.effective_gst_pct), "configuredTaxPct": float(b.rate_tax),
        "gstRates": gst_rates, "servicePct": float(b.rate_service),
        "discount": money(b.discount), "total": money(total),
        "paid": money(paid), "remaining": money(max(total - paid, ZERO)),
        "paymentNote": b.payment_note,
        "order": order_json(b.order, with_bill=False),
    }
    if detail:
        d["payments"] = [
            {"id": p.id, "method": p.method, "amount": money(p.amount), "reference": p.reference, "reversal": p.is_reversal}
            for p in payments if not p.is_draft
        ]
        d["draft"] = [{"method": p.method, "amount": money(p.amount), "reference": p.reference} for p in drafts]
        d["refundable"] = money(paid) if b.status in ("paid", "cancelled") else "0.00"
        d["audit"] = [audit_json(a) for a in b.audit.all()]
    return d


def audit_json(a):
    return {
        "id": a.id, "bill": a.bill.number, "action": a.action, "actor": a.actor.first_name or a.actor.username,
        "authorizedBy": (a.authorized_by.first_name or a.authorized_by.username) if a.authorized_by else None,
        "authorizedRole": a.authorized_by.role if a.authorized_by else None,
        "reason": a.reason, "amount": money(a.amount), "refundMethod": a.refund_method, "at": a.created_at.isoformat(),
    }


def parse_lines(raw, existing_ids=()):
    """[{menuItem, qty, variant?, addons?, note?}] -> validated lines with the unit price worked out."""
    if not isinstance(raw, list) or not raw:
        raise ValidationError({"items": "Add at least one item"})
    want = {}
    for line in raw:
        try:
            mid, qty = int(line.get("menuItem")), int(line.get("qty"))
        except (TypeError, ValueError, AttributeError):
            raise ValidationError({"items": "Invalid item"})
        if qty < 0 or qty > MAX_QTY:
            raise ValidationError({"items": f"Quantity must be 0-{MAX_QTY}"})
        addons = line.get("addons") or []
        if not isinstance(addons, list):
            raise ValidationError({"items": "Invalid add-ons"})
        names = sorted({clean_text(a if isinstance(a, str) else (a or {}).get("name"), 40) for a in addons} - {""})
        rec = {"mid": mid, "qty": qty, "variant": clean_text(line.get("variant"), 40), "addons": names,
               "note": clean_text(line.get("note"), 200),
               "custom": any(k in line for k in ("note", "variant", "addons"))}
        want[(mid, rec["variant"], tuple(names), rec["note"])] = rec
    want = {k: v for k, v in want.items() if v["qty"] > 0}
    if not want:
        raise ValidationError({"items": "Add at least one item"})
    ids = {v["mid"] for v in want.values()}
    menu = {m.id: m for m in MenuItem.objects.filter(id__in=ids) if m.available or m.id in existing_ids}
    if len(menu) != len(ids):
        raise ValidationError({"items": "Some items are not on the menu"})
    out = []
    for rec in want.values():
        m = menu[rec["mid"]]
        unit = m.price
        if rec["variant"]:
            v = next((x for x in m.variants if x.get("name") == rec["variant"]), None)
            if not v:
                raise ValidationError({"items": f"{m.name}: unknown size"})
            unit += Decimal(str(v.get("price", 0)))
        chosen = []
        for n in rec["addons"]:
            a = next((x for x in m.addons if x.get("name") == n), None)
            if not a:
                raise ValidationError({"items": f"{m.name}: unknown add-on {n}"})
            chosen.append({"name": n, "price": float(a.get("price", 0))})
            unit += Decimal(str(a.get("price", 0)))
        out.append({"menu": m, "qty": rec["qty"], "variant": rec["variant"], "addons": chosen, "note": rec["note"],
                    "custom": rec["custom"], "unit": unit})
    return out


def reserve_stock(menu_item, count):
    # Always lock and re-read the stock row. This prevents two simultaneous orders
    # (or two variants of the same dish) from overwriting each other's quantity.
    current = MenuItem.objects.select_for_update().get(pk=menu_item.pk)
    if current.stock_count < count:
        raise ValidationError({"items": f"Only {current.stock_count} {current.name} left in stock"})
    old_stock = current.stock_count
    current.stock_count = old_stock - count
    if current.stock_count == 0:
        current.available = False
        current.unavailable_reason = "Out of stock"
    current.save(update_fields=["stock_count", "available", "unavailable_reason"])
    # Keep the caller's in-memory object in sync for subsequent lines in this request.
    menu_item.stock_count = current.stock_count
    menu_item.available = current.available
    menu_item.unavailable_reason = current.unavailable_reason
    if old_stock >= current.low_stock_threshold > current.stock_count:
        from .services import notify
        notify("low_stock", f"Low stock alert: {current.name} has {current.stock_count} left (threshold {current.low_stock_threshold})", role="kitchen")
        notify("low_stock", f"Low stock alert: {current.name} has {current.stock_count} left", role="manager")
    if current.stock_count == 0:
        from .services import notify
        for target_role in ("waiter", "cashier", "manager", "owner", "kitchen"):
            notify("unavailable", f"{current.name} is out of stock", role=target_role)

def new_row(order, L, qty=None):
    m = L["menu"]
    count = qty or L["qty"]
    if order.status != "draft":
        reserve_stock(m, count)
    return OrderItem(order=order, menu_item=m, name=m.name, price=L["unit"], gst_pct=m.gst_pct, qty=count, note=L["note"],
                     variant=L["variant"], addons=L["addons"], station=m.station, target_min=m.prep_minutes)


def check_table(v):
    try:
        t = int(v)
    except (TypeError, ValueError):
        raise ValidationError({"table": "Select a table"})
    if not Table.objects.filter(number=t).exists():
        raise ValidationError({"table": "Select a valid table"})
    return t


def get_order(pk, lock=False):
    try:
        if lock:
            return Order.objects.select_for_update().get(pk=pk)
        return Order.objects.select_related("waiter", "bill").prefetch_related("items").get(pk=pk)
    except Order.DoesNotExist:
        raise NotFound("Order not found")


def send_to_kitchen(o, actor):
    """Turn a draft (or a brand new order) into a live order: bill + kitchen ticket + notification."""
    was_draft = o.status == "draft"
    if was_draft:
        for row in o.items.select_related("menu_item"):
            reserve_stock(row.menu_item, row.qty)
    o.status = "new"
    o.save(update_fields=["status"])
    Bill.objects.get_or_create(order=o)
    actor_name = (
        (actor.first_name or actor.username)
        if actor is not None
        else "QR customer"
    )
    log(o, "placed", f"{o.items.count()} items by {actor_name}", actor)
    notify("new_order", f"New order #{o.kot} for {table_label(o)}", order=o, role="kitchen")


# ---------------------------------------------------------------- menu & orders
class MenuView(APIView):
    def get(self, request):
        base = MenuItem.objects.filter(archived=False)
        items = base if request.query_params.get("all") == "1" else base.filter(available=True)
        return Response([menu_json(m) for m in items])


def menu_json(m):
    return {"id": m.id, "name": m.name, "cat": m.category, "price": float(m.price), "icon": m.icon,
            "available": m.available, "reason": m.unavailable_reason, "station": m.station,
            "prepMinutes": m.prep_minutes, "variants": m.variants, "addons": m.addons,
            "description": m.description, "image": (m.image_file.url if m.image_file else m.image_url),
            "stock": m.stock_count, "lowStockThreshold": m.low_stock_threshold, "gstPct": float(m.gst_pct)}


class OrdersView(APIView):
    permission_classes = [role_required("waiter", "kitchen", "cashier", "manager", "owner")]

    def get(self, request):
        start = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        qs = (Order.objects.filter(Q(created_at__gte=start) | ~Q(status__in=CLOSED))
              .select_related("waiter", "bill").prefetch_related("items"))
        if request.user.role == "waiter":
            qs = qs.filter(~Q(status="draft") | Q(waiter=request.user))  # only my own drafts
        else:
            qs = qs.exclude(status="draft")
        return Response([order_json(o) for o in qs])

    @transaction.atomic
    def post(self, request):
        if request.user.role not in ORDER_ROLES:
            raise PermissionDenied("You cannot create orders")
        d = request.data
        otype = d.get("orderType") or "dine_in"
        if otype not in ("dine_in", "takeaway", "delivery"):
            raise ValidationError({"orderType": "Invalid order type"})
        lines = parse_lines(d.get("items"))
        raw_guests = d.get("guests")
        try:
            if (
                isinstance(raw_guests, bool)
                or (isinstance(raw_guests, float) and not raw_guests.is_integer())
            ):
                raise ValueError
            guests = 1 if raw_guests in (None, "") else int(raw_guests)
        except (TypeError, ValueError):
            raise ValidationError({"guests": "Invalid number"})
        if not 1 <= guests <= 50:
            raise ValidationError({"guests": "Guests must be between 1 and 50"})
        table, phone, address = None, "", ""
        if otype == "dine_in":
            table = check_table(d.get("table"))
            table_record = Table.objects.get(number=table)
            max_guests = table_record.seats + 1
            if guests > max_guests:
                raise ValidationError({
                    "guests": f"This table allows up to {max_guests} guests ({table_record.seats} seats + 1 extra)"
                })
            if occupancy().get(table):
                raise ValidationError({"table": f"Table {table} already has an open order. Add items to it instead."})
            if table_record.status in ("cleaning", "out_of_service"):
                raise ValidationError({"table": f"Table {table} is not ready for guests"})
        elif otype == "delivery":
            phone = re.sub(r"[^0-9+\- ]", "", str(d.get("phone") or ""))[:20]
            address = clean_text(d.get("address"), 200)
            if len(re.sub(r"\D", "", phone)) < 7:
                raise ValidationError({"phone": "Enter the customer phone number"})
            if len(address) < 5:
                raise ValidationError({"address": "Enter the delivery address"})
        draft = bool(d.get("draft"))
        o = Order.objects.create(
            table=table, order_type=otype, waiter=request.user, guests=guests,
            customer_name=clean_text(d.get("customerName"), 80), customer_phone=phone, delivery_address=address,
            notes=clean_text(d.get("notes"), 200), status="draft" if draft else "new")
        OrderItem.objects.bulk_create([new_row(o, L) for L in lines])
        if draft:
            log(o, "draft", "saved as draft", request.user)
        else:
            send_to_kitchen(o, request.user)
        return Response(order_json(get_order(o.pk)), status=201)


class OrderDetailView(APIView):
    permission_classes = [role_required(*STAFF_ROLES)]

    def get(self, request, pk):
        o = get_order(pk)
        d = order_json(o)
        d["events"] = [{"action": e.action, "detail": e.detail, "at": ms(e.created_at),
                        "by": (e.actor.first_name or e.actor.username) if e.actor else "System"}
                       for e in o.events.select_related("actor")]
        return Response(d)

    @transaction.atomic
    def delete(self, request, pk):
        """Throw away a draft."""
        if request.user.role not in FLOOR_ROLES:
            raise PermissionDenied("You cannot do this")
        o = get_order(pk, lock=True)
        if o.status != "draft":
            raise ValidationError({"detail": "Only a draft can be deleted"})
        o.delete()
        return Response(status=204)


class OrderSendView(APIView):
    """Send a saved draft to the kitchen."""
    permission_classes = [role_required(*FLOOR_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status != "draft":
            raise ValidationError({"detail": "This order was already sent"})
        if o.order_type == "dine_in":
            if occupancy().get(o.table):
                raise ValidationError({"table": f"Table {o.table} already has an open order"})
        if not o.items.exists():
            raise ValidationError({"items": "Add at least one item"})
        send_to_kitchen(o, request.user)
        return Response(order_json(get_order(pk)))


def fit_rows(order, L, rows):
    """Plain line (no note/size): the rows of this dish must add up to qty. Extra quantity becomes a NEW row
    so the kitchen sees it; cuts come off the last rows. Returns (rows kept, True if something new was added)."""
    total = sum(r.qty for r in rows)
    if L["qty"] > total:
        if all(r.status == "pending" for r in rows):  # kitchen has not started: just raise the quantity
            reserve_stock(L["menu"], L["qty"] - total)
            rows[-1].qty += L["qty"] - total
            rows[-1].save(update_fields=["qty"])
            return rows, True
        extra = new_row(order, L, qty=L["qty"] - total)
        extra.save()
        return rows + [extra], True
    left, kept = L["qty"], []
    for r in rows:
        if left <= 0:
            break
        if r.qty > left:
            r.qty = left
            r.save(update_fields=["qty"])
        left -= r.qty
        kept.append(r)
    return kept, False


class OrderItemsView(APIView):
    """Replace the item list of an order that has not been paid / cancelled yet."""
    permission_classes = [role_required(*ORDER_ROLES)]

    @transaction.atomic
    def put(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status in CLOSED:
            raise ValidationError({"detail": "This order is closed. Items cannot be changed."})
        rows = list(o.items.all())
        lines = parse_lines(request.data.get("items"), existing_ids={r.menu_item_id for r in rows})
        by_dish = {}
        for r in rows:
            by_dish.setdefault(r.menu_item_id, []).append(r)
        keep, added = set(), False
        for L in lines:
            mine = by_dish.get(L["menu"].id, [])
            if not L["custom"] and mine:
                kept, grew = fit_rows(o, L, mine)
                keep.update(r.id for r in kept)
                added = added or grew
                continue
            sig = (L["variant"], tuple(sorted(a["name"] for a in L["addons"])), L["note"])
            row = next((r for r in mine if r.id not in keep
                        and (r.variant, tuple(sorted(a["name"] for a in r.addons)), r.note) == sig), None)
            if row:
                keep.add(row.id)
                if row.qty != L["qty"]:
                    if L["qty"] > row.qty and row.status != "pending":
                        extra = new_row(o, L, qty=L["qty"] - row.qty)
                        extra.save()
                        keep.add(extra.id)
                        added = True
                    else:
                        row.qty = L["qty"]
                        row.save(update_fields=["qty"])
            else:
                r = new_row(o, L)
                r.save()
                keep.add(r.id)
                added = True
        o.items.exclude(id__in=keep).delete()
        if o.status != "draft":
            if added:
                o.accepted_at = None
                o.bill_requested = False
                o.status = "new"
                o.save(update_fields=["accepted_at", "bill_requested", "status"])
                log(o, "items_added", "items added to the order", request.user)
                notify("new_order", f"Items added to #{o.kot} ({table_label(o)})", order=o, role="kitchen")
            else:
                sync_status(o, request.user)
        return Response(order_json(get_order(pk)))


class OrderStatusView(APIView):
    permission_classes = [role_required(*STAFF_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        nxt = request.data.get("status")
        allowed = TRANSITIONS.get((o.status, nxt))
        if not allowed:
            raise ValidationError({"detail": f"Cannot move an order from {o.status} to {nxt}"})
        if request.user.role not in allowed:
            raise PermissionDenied("You cannot do this step")
        if o.on_hold and nxt != "served":
            raise ValidationError({"detail": "This order is on hold"})
        now = timezone.now()
        items = list(o.items.all())
        if nxt == "accepted":
            o.accepted_at = now
        elif nxt == "preparing":
            o.accepted_at = o.accepted_at or now
            for i in items:
                if i.status == "pending":
                    i.status, i.started_at = "preparing", now
                    i.save(update_fields=["status", "started_at"])
        elif nxt == "ready":
            o.accepted_at = o.accepted_at or now
            for i in items:
                if i.status in ("pending", "preparing"):
                    i.status, i.started_at, i.ready_at = "ready", i.started_at or now, now
                    i.save(update_fields=["status", "started_at", "ready_at"])
        elif nxt == "served":
            o.accepted_at = o.accepted_at or now
            for i in items:
                if i.status == "ready":
                    i.status, i.served_at = "served", now
                    i.save(update_fields=["status", "served_at"])
        o.save()
        sync_status(o, request.user)
        return Response(order_json(get_order(pk)))


# ---------------------------------------------------------------- bills
def bills_qs():
    return (Bill.objects.select_related("order", "order__waiter")
            .prefetch_related("order__items", "payments", "audit", "audit__actor", "audit__authorized_by", "audit__bill"))


class BillsView(APIView):
    permission_classes = [role_required(*BILL_ROLES)]

    def get(self, request):
        qs = bills_qs()
        st = request.query_params.get("status")
        if st in ("open", "paid", "cancelled"):
            qs = qs.filter(status=st)
        if request.query_params.get("today") == "1":
            start = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
            qs = qs.filter(Q(created_at__gte=start) | Q(status="open"))
        return Response([bill_json(b) for b in qs[:200]])


class BillDetailView(APIView):
    permission_classes = [role_required(*BILL_ROLES)]

    def get(self, request, pk):
        try:
            return Response(bill_json(bills_qs().get(pk=pk), detail=True))
        except Bill.DoesNotExist:
            raise ValidationError({"detail": "Bill not found"})


class BillSummaryView(APIView):
    permission_classes = [role_required(*BILL_ROLES)]

    def get(self, request):
        start = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        pays = Payment.objects.filter(is_draft=False, created_at__gte=start)
        by = {"cash": ZERO, "upi": ZERO, "card": ZERO, "zomato": ZERO, "swiggy": ZERO}
        for p in pays:
            by[p.method] += p.amount  # reversals are negative, so this is net
        return Response({
            "pending": Bill.objects.filter(status="open").count(),
            "paidToday": Bill.objects.filter(status="paid", paid_at__gte=start).count(),
            "cancelledToday": Bill.objects.filter(status="cancelled", cancelled_at__gte=start).count(),
            "collected": money(sum(by.values(), ZERO)),
            "byMethod": {k: money(v) for k, v in by.items()},
        })


class BillPayView(APIView):
    """Record one or more payment instalments until the bill is fully settled."""
    permission_classes = [role_required(*BILL_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        try:
            b = Bill.objects.select_for_update().select_related("order").get(pk=pk)
        except Bill.DoesNotExist:
            raise ValidationError({"detail": "Bill not found"})
        if b.status != "open":
            raise ValidationError({"detail": f"This bill is already {b.status}"})
        if b.order.status in ("draft", "new") or not b.order.accepted_at:
            raise ValidationError({
                "detail": "The kitchen has not accepted this order yet. Payment can be collected only after the kitchen accepts it."
            })
        draft = bool(request.data.get("draft"))
        raw = request.data.get("payments")
        if not isinstance(raw, list):
            raise ValidationError({"payments": "Enter at least one payment"})
        rows, seen = [], set()
        for p in raw:
            method = str(p.get("method", "")).lower()
            if method not in ("cash", "upi", "card", "zomato", "swiggy"):
                raise ValidationError({"payments": "Unknown payment method"})
            amt = to_money(p.get("amount", 0), method)
            if amt == 0:
                continue
            if method in seen:
                raise ValidationError({"payments": f"{method.upper()} was entered twice"})
            seen.add(method)
            ref = str(p.get("reference") or "").strip()[:60]
            rows.append((method, amt, ref))
        allocated = sum((r[1] for r in rows), ZERO)
        if not rows:
            raise ValidationError({"payments": "Enter at least one payment"})
        already_paid = sum((p.amount for p in b.payments.filter(is_draft=False, is_reversal=False)), ZERO)
        total = b.total.quantize(Decimal("1"), rounding=ROUND_CEILING) if request.data.get("roundUp") else b.total
        remaining = max(total - already_paid, ZERO)
        if allocated > remaining:
            raise ValidationError({"payments": f"Allocated {money(allocated)} is more than the remaining balance ({money(remaining)})"})
        note = str(request.data.get("note") or "").strip()[:300]
        b.payments.filter(is_draft=True).delete()
        Payment.objects.bulk_create([
            Payment(bill=b, method=m, amount=a, reference=r, is_draft=draft, received_by=request.user) for m, a, r in rows
        ])
        b.payment_note = note
        if not draft:
            new_paid = already_paid + allocated
            if new_paid >= total:
                b.status, b.paid_at = "paid", timezone.now()
                b.order.status = "paid"
                b.order.save(update_fields=["status"])
                free_tables(b.order, "cleaning")
            AuditEntry.objects.create(bill=b, action="payment_recorded", actor=request.user, amount=allocated,
                                      reason=" + ".join(f"{m.upper()} {money(a)}" for m, a, _ in rows))
        b.save()
        return Response(bill_json(bills_qs().get(pk=b.pk), detail=True))


class BillCancelView(APIView):
    """Cancel a bill. Needs a manager/owner to authorize with their own password.
    The bill stays in history; money already taken is reversed by negative payment rows."""
    permission_classes = [role_required(*BILL_ROLES)]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "authorize"

    @transaction.atomic
    def post(self, request, pk):
        reason = str(request.data.get("reason") or "").strip()
        if len(reason) < 5:
            raise ValidationError({"reason": "Give a reason (at least 5 characters)"})
        who = str(request.data.get("authorizedBy") or "").strip()
        code = request.data.get("authorizationCode") or ""
        approver = User.objects.filter(username__iexact=who, is_active=True, role__in=["manager", "owner"]).first()
        if not approver or not code or not approver.check_password(code):
            raise ValidationError({"authorization": "Authorization failed. Check the manager/owner username and code."})
        try:
            b = Bill.objects.select_for_update().select_related("order").get(pk=pk)
        except Bill.DoesNotExist:
            raise ValidationError({"detail": "Bill not found"})
        if b.status == "cancelled":
            raise ValidationError({"detail": "This bill is already cancelled"})

        refund = ZERO
        if b.status == "paid":
            for p in b.payments.filter(is_draft=False, is_reversal=False):
                Payment.objects.create(bill=b, method=p.method, amount=-p.amount, reference=p.reference,
                                       is_reversal=True, received_by=request.user)
                refund += p.amount
        b.payments.filter(is_draft=True).delete()
        b.status, b.cancelled_at = "cancelled", timezone.now()
        b.save()
        b.order.status = "cancelled"
        b.order.save(update_fields=["status"])
        free_tables(b.order, "available")
        AuditEntry.objects.create(bill=b, action="bill_cancelled", actor=request.user, authorized_by=approver, reason=reason[:300],
                                  amount=refund, refund_method="Original payment method" if refund else "")
        return Response(bill_json(bills_qs().get(pk=b.pk), detail=True))


class AuditView(APIView):
    permission_classes = [role_required("manager", "owner")]

    def get(self, request):
        qs = AuditEntry.objects.select_related("bill", "actor", "authorized_by")[:200]
        return Response([audit_json(a) for a in qs])