"""Phase 1: floor (tables, transfer, combine, bill request, serving), kitchen tools and notifications."""
from datetime import timedelta, datetime
from decimal import Decimal

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from accounts.permissions import role_required

from .models import AuditEntry, MenuItem, Notification, OrderItem, Table, effective_gst_pct, gst_breakdown
from .services import RUNNING, log, notify, occupancy, sync_status, table_label
from .views import FLOOR_ROLES, KITCHEN_ROLES, STAFF_ROLES, clean_text, get_order, menu_json, money, ms, order_json

TABLE_VIEW_ROLES = ("waiter", "cashier", "manager", "owner")


def parse_reserved_at(value, now_local):
    raw = str(value).strip()
    try:
        reserved_at = datetime.strptime(raw, "%Y-%m-%dT%H:%M")
    except ValueError:
        try:
            reserved_time = datetime.strptime(raw, "%H:%M").time()
        except ValueError:
            reserved_time = datetime.strptime(raw, "%I:%M %p").time()
        reserved_at = datetime.combine(now_local.date(), reserved_time)
    return reserved_at.replace(tzinfo=now_local.tzinfo)


def order_amounts(o):
    items = list(o.items.all())
    subtotal = sum((i.line_total for i in items), Decimal("0"))
    tax = sum((i.gst_amount for i in items), Decimal("0"))
    return {
        "subtotal": subtotal,
        "gst": tax,
        "gstPct": effective_gst_pct(subtotal, tax),
        "total": subtotal + tax,
        "gstRates": [
            {"gstPct": float(row["gstPct"]), "taxable": money(row["taxable"]), "tax": money(row["tax"])}
            for row in gst_breakdown(items)
        ],
    }


# ---------------------------------------------------------------- tables
class TablesView(APIView):
    """Live floor: every table with its effective status (available / occupied / billing_pending / reserved / cleaning)."""
    permission_classes = [role_required(*TABLE_VIEW_ROLES)]

    def get(self, request):
        used = occupancy()
        out = []
        now_local = timezone.localtime()
        for t in Table.objects.all():
            if t.status == "reserved" and t.reserved_at and not t.reservation_alerted:
                try:
                    reserved_at = parse_reserved_at(t.reserved_at, now_local)
                    # Notify the manager only after the reservation is 5 minutes overdue.
                    if now_local >= reserved_at + timedelta(minutes=5):
                        notify(
                            "reservation_overdue",
                            f"Reservation is 5+ minutes overdue for Table {t.number} ({t.reserved_for})",
                            role="manager",
                        )
                        t.reservation_alerted = True
                        t.save(update_fields=["reservation_alerted"])
                except ValueError:
                    # Invalid reservation time should not break the floor API.
                    pass
            o = used.get(t.number)
            d = {"number": t.number, "seats": t.seats, "floor": t.floor, "status": t.status,
                 "reservedFor": t.reserved_for, "reservedAt": t.reserved_at, "order": None}
            if o:
                d["status"] = "billing_pending" if o.bill_requested else "occupied"
                amounts = order_amounts(o)
                d["order"] = {
                    "id": o.id, "kot": o.kot, "code": o.code, "guests": o.guests,
                    "waiterName": o.waiter.first_name if o.waiter and o.waiter.first_name else ("QR Order" if not o.waiter else o.waiter.username),
                    "waiter": o.waiter.username if o.waiter else "qr-order", "since": ms(o.created_at), "status": o.status, "main": o.table == t.number,
                    "mainTable": o.table, "combinedWith": o.combined_with or [], "total": float(amounts["total"]),
                    "subtotal": float(amounts["subtotal"]), "gst": float(amounts["gst"]), "gstPct": float(amounts["gstPct"]),
                    "gstRates": amounts["gstRates"], "billRequested": o.bill_requested,
                }
            out.append(d)
        return Response(out)

    def post(self, request):
        """Owner / manager add a table. Tables are never created automatically."""
        if request.user.role not in ("owner", "manager"):
            raise PermissionDenied("Only the owner or manager can create tables")
        number, seats = parse_table(request.data)
        if Table.objects.filter(number=number).exists():
            raise ValidationError({"number": "This table number already exists"})
        t = Table.objects.create(number=number, seats=seats, floor=clean_text(request.data.get("floor") or "Ground Floor", 40) or "Ground Floor")
        return Response({"id": t.id, "number": t.number, "seats": t.seats, "floor": t.floor, "status": t.status}, status=201)


def parse_table(data):
    try:
        number, seats = int(data.get("number")), int(data.get("seats", 4))
    except (TypeError, ValueError):
        raise ValidationError({"number": "Table number and seats must be numbers"})
    if not 1 <= number <= 500:
        raise ValidationError({"number": "Table number must be 1-500"})
    if not 1 <= seats <= 8:
        raise ValidationError({"seats": "Seats must be 1-8"})
    return number, seats


class TableDetailView(APIView):
    """Edit seats / floor, or remove a table that is not in use."""
    permission_classes = [role_required("owner", "manager")]

    def patch(self, request, number):
        try:
            t = Table.objects.get(number=number)
        except Table.DoesNotExist:
            raise ValidationError({"detail": "Table not found"})
        if "seats" in request.data:
            _, t.seats = parse_table({"number": number, "seats": request.data["seats"]})
        if "floor" in request.data:
            t.floor = clean_text(request.data["floor"], 40) or t.floor
        t.save()
        return Response({"number": t.number, "seats": t.seats, "floor": t.floor, "status": t.status})

    def delete(self, request, number):
        if occupancy().get(number):
            raise ValidationError({"detail": f"Table {number} has a running order"})
        Table.objects.filter(number=number).delete()
        return Response(status=204)


class TableStatusView(APIView):
    """Mark a free table as cleaning / available / reserved / out of service."""
    permission_classes = [role_required(*FLOOR_ROLES)]

    def post(self, request, number):
        try:
            t = Table.objects.get(number=number)
        except Table.DoesNotExist:
            raise ValidationError({"detail": "Table not found"})
        if occupancy().get(t.number):
            raise ValidationError({"detail": "This table has a running order"})
        st = request.data.get("status")
        if st not in ("available", "reserved", "cleaning", "out_of_service"):
            raise ValidationError({"status": "Invalid status"})
        if st == "out_of_service" and request.user.role == "waiter":
            raise PermissionDenied("Only a manager can take a table out of service")
        t.status = st
        if st == "reserved":
            who = clean_text(request.data.get("reservedFor"), 80)
            if not who:
                raise ValidationError({"reservedFor": "Enter the guest name"})
            raw_party_size = request.data.get("partySize", t.seats)
            try:
                if (
                    isinstance(raw_party_size, bool)
                    or (isinstance(raw_party_size, float) and not raw_party_size.is_integer())
                ):
                    raise ValueError
                party_size = int(raw_party_size)
            except (TypeError, ValueError):
                raise ValidationError({"partySize": "Choose a valid party size"})
            max_party_size = t.seats + 1
            if not 1 <= party_size <= max_party_size:
                raise ValidationError({
                    "partySize": f"This table allows 1-{max_party_size} people ({t.seats} seats + 1 extra)"
                })
            raw_reserved_at = clean_text(request.data.get("reservedAt"), 20)
            if not raw_reserved_at:
                raise ValidationError({"reservedAt": "Choose a booking date and time"})
            now_local = timezone.localtime()
            try:
                reserved_at = parse_reserved_at(raw_reserved_at, now_local)
            except ValueError:
                raise ValidationError({"reservedAt": "Choose a valid booking date and time"})
            if reserved_at < now_local.replace(second=0, microsecond=0):
                raise ValidationError({"reservedAt": "Booking date and time cannot be in the past"})
            t.reserved_for = who
            t.reserved_at = reserved_at.strftime("%Y-%m-%dT%H:%M")
            t.reservation_alerted = False
        else:
            t.reserved_for = t.reserved_at = ""
            t.reservation_alerted = False
        t.save()
        return Response({"number": t.number, "status": t.status})


class TransferView(APIView):
    permission_classes = [role_required(*FLOOR_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status not in RUNNING or o.order_type != "dine_in":
            raise ValidationError({"detail": "Only a running dine-in order can be moved"})
        try:
            to = int(request.data.get("toTable"))
            target = Table.objects.get(number=to)
        except (TypeError, ValueError, Table.DoesNotExist):
            raise ValidationError({"toTable": "Select a table"})
        if to == o.table:
            raise ValidationError({"toTable": "Order is already on this table"})
        if occupancy().get(to) or target.status not in ("available", "reserved"):
            raise ValidationError({"toTable": f"Table {to} is not free"})
        old = o.table
        reason = clean_text(request.data.get("reason"), 200)
        o.table = to
        o.combined_with = [t for t in (o.combined_with or []) if t != to]
        o.save(update_fields=["table", "combined_with"])
        Table.objects.filter(number=old).update(status="available", reserved_for="", reserved_at="")
        log(o, "transferred", f"T{old} to T{to}. {reason}".strip(), request.user)
        notify("transfer", f"Order #{o.kot} moved from T{old} to T{to}", order=o, role="kitchen")
        return Response(order_json(get_order(pk)))


class CombineView(APIView):
    """Join extra tables to a running order (bigger groups), or split them again."""
    permission_classes = [role_required(*FLOOR_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status not in RUNNING or o.order_type != "dine_in":
            raise ValidationError({"detail": "Only a running dine-in order can use combined tables"})
        if request.data.get("split"):
            o.combined_with = []
            o.save(update_fields=["combined_with"])
            log(o, "tables_split", "combined tables separated", request.user)
            return Response(order_json(get_order(pk)))
        raw = request.data.get("tables")
        if not isinstance(raw, list) or not raw:
            raise ValidationError({"tables": "Select the tables to combine"})
        try:
            nums = sorted({int(x) for x in raw} - {o.table})
        except (TypeError, ValueError):
            raise ValidationError({"tables": "Invalid tables"})
        if not nums:
            raise ValidationError({"tables": "Select at least one more table"})
        used = occupancy()
        free = {t.number: t for t in Table.objects.filter(number__in=nums)}
        for n in nums:
            if n not in free or used.get(n) or free[n].status not in ("available", "reserved"):
                raise ValidationError({"tables": f"Table {n} is not free"})
        o.combined_with = sorted(set(o.combined_with or []) | set(nums))
        o.save(update_fields=["combined_with"])
        log(o, "tables_combined", f"T{o.table} + " + ", ".join(f"T{n}" for n in nums)
            + (f". {clean_text(request.data.get('reason'), 200)}" if request.data.get("reason") else ""), request.user)
        return Response(order_json(get_order(pk)))


# ---------------------------------------------------------------- waiter actions on an order
class RequestBillView(APIView):
    permission_classes = [role_required(*FLOOR_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status not in RUNNING:
            raise ValidationError({"detail": "This order cannot be billed now"})
        if o.bill_requested:
            raise ValidationError({"detail": "The bill was already requested"})
        o.bill_requested, o.bill_requested_at = True, timezone.now()
        o.bill_note = clean_text(request.data.get("note"), 200)
        o.save(update_fields=["bill_requested", "bill_requested_at", "bill_note"])
        log(o, "bill_requested", o.bill_note, request.user)
        notify("bill_request", f"{table_label(o)} is ready to pay (#{o.kot})", order=o, role="cashier")
        return Response(order_json(get_order(pk)))


class ServeView(APIView):
    """Mark ready items as served (all ready items when no list is sent)."""
    permission_classes = [role_required(*FLOOR_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status not in RUNNING:
            raise ValidationError({"detail": "This order is closed"})
        ids = request.data.get("items")
        qs = o.items.filter(status="ready")
        if isinstance(ids, list):
            qs = qs.filter(id__in=[i for i in ids if isinstance(i, int)])
        now, n = timezone.now(), 0
        for i in qs:
            i.status, i.served_at = "served", now
            i.save(update_fields=["status", "served_at"])
            n += 1
        if not n:
            raise ValidationError({"detail": "Nothing is ready to serve"})
        if not o.accepted_at:
            o.accepted_at = now
            o.save(update_fields=["accepted_at"])
        sync_status(o, request.user)
        return Response(order_json(get_order(pk)))


# ---------------------------------------------------------------- kitchen
ITEM_STEPS = {("pending", "preparing"): KITCHEN_ROLES, ("preparing", "ready"): KITCHEN_ROLES,
              ("pending", "ready"): KITCHEN_ROLES, ("ready", "served"): FLOOR_ROLES,
              ("pending", "cancelled"): KITCHEN_ROLES, ("preparing", "cancelled"): KITCHEN_ROLES,
              ("ready", "cancelled"): KITCHEN_ROLES}


class ItemStatusView(APIView):
    """Move ONE item of a ticket (kitchen: preparing / ready, waiter: served)."""
    permission_classes = [role_required(*STAFF_ROLES)]

    @transaction.atomic
    def post(self, request, pk, line):
        o = get_order(pk, lock=True)
        try:
            i = o.items.get(pk=line)
        except OrderItem.DoesNotExist:
            raise ValidationError({"detail": "Item not found"})
        nxt = request.data.get("status")
        allowed = ITEM_STEPS.get((i.status, nxt))
        if not allowed:
            raise ValidationError({"detail": f"Cannot move an item from {i.status} to {nxt}"})
        if request.user.role not in allowed:
            raise PermissionDenied("You cannot do this step")
        if o.status not in RUNNING:
            raise ValidationError({"detail": "This order is closed"})
        if o.on_hold and nxt != "served":
            raise ValidationError({"detail": "This order is on hold"})
        if nxt == "cancelled":
            reason = clean_text(request.data.get("reason"), 200)
            if len(reason) < 5:
                raise ValidationError({"reason": "Give a cancellation reason (at least 5 characters)"})
            log(o, "item_cancelled", f"{i.name} × {i.qty}: {reason}", request.user)
        now = timezone.now()
        i.status = nxt
        if nxt == "preparing":
            i.started_at = now
        elif nxt == "ready":
            i.started_at, i.ready_at = i.started_at or now, now
        else:
            i.served_at = now
        if nxt in ("preparing", "ready", "served") and not o.accepted_at:
            o.accepted_at = now
            o.save(update_fields=["accepted_at"])
        i.save()
        sync_status(o, request.user)
        return Response(order_json(get_order(pk)))


class HoldView(APIView):
    permission_classes = [role_required(*KITCHEN_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        if o.status not in RUNNING:
            raise ValidationError({"detail": "This order is closed"})
        hold = bool(request.data.get("hold", True))
        o.on_hold = hold
        o.save(update_fields=["on_hold"])
        log(o, "on_hold" if hold else "resumed", clean_text(request.data.get("reason"), 200), request.user)
        notify("hold", f"Order #{o.kot} ({table_label(o)}) is {'on hold' if hold else 'back on'}", order=o, user=o.waiter)
        return Response(order_json(get_order(pk)))


class KitchenCancelView(APIView):
    """The kitchen cancels a ticket that has not been paid (needs a reason, logged in the audit trail)."""
    permission_classes = [role_required(*KITCHEN_ROLES)]

    @transaction.atomic
    def post(self, request, pk):
        o = get_order(pk, lock=True)
        reason = clean_text(request.data.get("reason"), 300)
        if len(reason) < 5:
            raise ValidationError({"reason": "Give a reason (at least 5 characters)"})
        if o.status not in RUNNING:
            raise ValidationError({"detail": "This order is closed"})
        bill = getattr(o, "bill", None)
        if bill and bill.payments.filter(is_draft=False).exists():
            raise ValidationError({"detail": "Payment was already taken. Cancel it from billing."})
        o.status = "cancelled"
        o.save(update_fields=["status"])
        if bill:
            bill.status, bill.cancelled_at = "cancelled", timezone.now()
            bill.save(update_fields=["status", "cancelled_at"])
            AuditEntry.objects.create(bill=bill, action="order_cancelled", actor=request.user, reason=reason)
        from .services import free_tables
        free_tables(o, "available")
        log(o, "cancelled", reason, request.user)
        notify("hold", f"Order #{o.kot} ({table_label(o)}) was cancelled by the kitchen", order=o, user=o.waiter)
        return Response(order_json(get_order(pk)))


class PrepTimesView(APIView):
    """Elapsed time against the target for every item still being prepared."""
    permission_classes = [role_required(*KITCHEN_ROLES)]

    def get(self, request):
        now = timezone.now()
        rows = []
        qs = (OrderItem.objects.filter(order__status__in=RUNNING, status__in=("pending", "preparing"))
              .select_related("order").order_by("order_id", "id"))
        for i in qs:
            began = i.started_at or i.order.created_at
            el = max(0, int((now - began).total_seconds() // 60))
            state = "delayed" if el > i.target_min else "approaching" if el >= max(1, int(i.target_min * 0.8)) else "on_time"
            rows.append({"lineId": i.id, "orderId": i.order_id, "kot": i.order.kot, "label": table_label(i.order),
                         "name": i.name, "qty": i.qty, "station": i.station, "status": i.status,
                         "receivedAt": ms(i.order.created_at), "startedAt": ms(i.started_at),
                         "elapsed": el, "target": i.target_min, "state": state, "onHold": i.order.on_hold})
        today = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        done = [(i.ready_at - i.started_at).total_seconds() / 60
                for i in OrderItem.objects.filter(ready_at__gte=today, started_at__isnull=False)]
        return Response({
            "active": len(rows), "avgPrep": round(sum(done) / len(done)) if done else 0,
            "onTime": sum(r["state"] == "on_time" for r in rows),
            "approaching": sum(r["state"] == "approaching" for r in rows),
            "delayed": sum(r["state"] == "delayed" for r in rows), "items": rows,
        })


class MenuAvailabilityView(APIView):
    """Kitchen marks a dish available / unavailable. Waiters are notified."""
    permission_classes = [role_required(*KITCHEN_ROLES)]

    def post(self, request, pk):
        try:
            m = MenuItem.objects.get(pk=pk)
        except MenuItem.DoesNotExist:
            raise ValidationError({"detail": "Item not found"})
        available = bool(request.data.get("available"))
        if available and m.stock_count <= 0:
            raise ValidationError({"available": "Add stock quantity before marking this dish available"})
        reason = "" if available else (clean_text(request.data.get("reason"), 100) or "Out of stock")
        if m.available == available and m.unavailable_reason == reason:
            return Response(menu_json(m))
        m.available, m.unavailable_reason = available, reason
        m.save(update_fields=["available", "unavailable_reason"])
        for target_role in ("waiter", "cashier", "manager", "owner", "kitchen", "admin"):
            notify("unavailable", f"{m.name} is now available" if available else f"{m.name} is unavailable ({reason})", role=target_role)
        return Response(menu_json(m))


class KitchenStockView(APIView):
    permission_classes = [role_required("kitchen", "manager", "owner")]

    def get(self, request):
        return Response([menu_json(m) for m in MenuItem.objects.filter(archived=False)])

    def patch(self, request):
        try:
            item = MenuItem.objects.get(pk=int(request.data.get("id")))
            stock = int(request.data.get("stock"))
        except (TypeError, ValueError, MenuItem.DoesNotExist):
            raise ValidationError({"stock": "Select a valid dish and stock quantity"})
        if not 0 <= stock <= 100000:
            raise ValidationError({"stock": "Stock must be between 0 and 100000"})
        item.stock_count = stock
        if stock > 0 and not item.available:
            item.available, item.unavailable_reason = True, ""
        elif stock == 0:
            item.available, item.unavailable_reason = False, "Out of stock"
        item.save(update_fields=["stock_count", "available", "unavailable_reason"])
        return Response(menu_json(item))


# ---------------------------------------------------------------- notifications
def mine(user):
    since = timezone.now() - timedelta(hours=12)
    return Notification.objects.filter(created_at__gte=since).filter(Q(user=user) | Q(user__isnull=True, role=user.role))


class NotificationsView(APIView):
    def get(self, request):
        qs = mine(request.user)
        rows = list(qs[:30])
        return Response({
            "unread": qs.filter(read=False).count(),
            "items": [{"id": n.id, "kind": n.kind, "message": n.message, "orderId": n.order_id, "read": n.read,
                       "at": ms(n.created_at)} for n in rows],
        })

    def post(self, request):
        """Alert the waiter for a ready order, or mark my notifications as read."""
        order_id = request.data.get("orderId")
        if order_id is not None:
            if request.user.role not in KITCHEN_ROLES:
                raise PermissionDenied("Only the kitchen can alert the waiter")
            try:
                o = get_order(int(order_id))
            except (TypeError, ValueError):
                raise ValidationError({"orderId": "Invalid order"})
            if o.status != "ready":
                raise ValidationError({"detail": "Only a ready order can be announced"})
            where = table_label(o)
            message = (
                f"Order #{o.kot} is ready for delivery to {where}"
                if o.order_type == "dine_in"
                else f"Order #{o.kot} is ready for pickup"
            )
            notify("ready", message, order=o, user=o.waiter, role="" if o.waiter else "waiter")
            log(o, "notified", "waiter alerted", request.user)
            return Response({
                "ok": True,
                "message": message,
                "waiter": (o.waiter.first_name or o.waiter.username) if o.waiter else "Floor team",
            })
        qs = mine(request.user).filter(read=False)
        ids = request.data.get("ids")
        if isinstance(ids, list):
            qs = qs.filter(id__in=[i for i in ids if isinstance(i, int)])
        qs.update(read=True)
        return Response({"ok": True})