"""Inventory: stock items, stock in / out / waste / count, suppliers, low-stock alerts."""
from decimal import Decimal, InvalidOperation

from django.db import IntegrityError, transaction

from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import role_required
from restaurant.services import notify
from restaurant.views import clean_text, ms

from .models import StockItem, StockMovement, Supplier

ADMINS = ("manager", "owner")
READERS = ("manager", "owner", "kitchen")  # kitchen can see stock and log usage / waste
MAX_QTY = Decimal("1000000")


def num(v, field, allow_zero=True):
    try:
        d = Decimal(str(v)).quantize(Decimal("0.001"))
    except (InvalidOperation, ValueError):
        raise ValidationError({field: "Enter a valid number"})
    if d < 0 or d > MAX_QTY or (d == 0 and not allow_zero):
        raise ValidationError({field: "Number is out of range" if d else "Must be more than 0"})
    return d


def item_json(i):
    return {"id": i.id, "name": i.name, "category": i.category, "unit": i.unit, "quantity": float(i.quantity),
            "minimum": float(i.minimum), "cost": float(i.cost), "value": float(i.value), "low": i.low,
            "out": i.quantity <= 0, "supplierId": i.supplier_id, "supplier": i.supplier.name if i.supplier else "",
            "active": i.active}


def move_json(m):
    return {"id": m.id, "item": m.item.name, "unit": m.item.unit, "kind": m.kind, "quantity": float(m.quantity),
            "balance": float(m.balance), "note": m.note, "supplier": m.supplier.name if m.supplier else "",
            "by": (m.user.first_name or m.user.username) if m.user else "", "at": ms(m.created_at)}


def supplier_json(s):
    return {"id": s.id, "name": s.name, "phone": s.phone, "notes": s.notes, "active": s.active,
            "items": s.items.filter(active=True).count()}


def supplier_of(v):
    if v in (None, "", 0):
        return None
    try:
        return Supplier.objects.get(pk=int(v), active=True)
    except (Supplier.DoesNotExist, TypeError, ValueError):
        raise ValidationError({"supplierId": "Supplier not found"})


def alert_if_crossed(item, before):
    """One alert when stock drops to / below the minimum (not on every later movement)."""
    if item.minimum > 0 and before > item.minimum >= item.quantity or (item.quantity <= 0 < before):
        word = "is out of stock" if item.quantity <= 0 else f"is low ({item.quantity.normalize():f} {item.unit} left)"
        for role in ("manager", "owner", "kitchen"):
            notify("low_stock", f"{item.name} {word}", role=role)


class ItemsView(APIView):
    permission_classes = [role_required(*READERS)]

    def get(self, request):
        qs = StockItem.objects.select_related("supplier")
        if request.query_params.get("inactive") != "1":
            qs = qs.filter(active=True)
        return Response([item_json(i) for i in qs])

    @transaction.atomic
    def post(self, request):
        if request.user.role not in ADMINS:
            raise ValidationError({"detail": "Only a manager or owner can add stock items"})
        d = request.data
        name = clean_text(d.get("name"), 80)
        if len(name) < 2:
            raise ValidationError({"name": "Name must be at least 2 characters"})
        unit = clean_text(d.get("unit") or "kg", 10)
        if not unit:
            raise ValidationError({"unit": "Unit is required"})
        qty = num(d.get("quantity", 0), "quantity")
        try:
            item = StockItem.objects.create(
                name=name, category=clean_text(d.get("category") or "General", 40) or "General", unit=unit,
                quantity=qty, minimum=num(d.get("minimum", 0), "minimum"), cost=num(d.get("cost", 0), "cost"),
                supplier=supplier_of(d.get("supplierId")))
        except IntegrityError:
            raise ValidationError({"name": "This stock item already exists"})
        if qty > 0:
            StockMovement.objects.create(item=item, kind="in", quantity=qty, balance=qty, note="Opening stock", user=request.user)
        return Response(item_json(item), status=201)


class ItemDetailView(APIView):
    permission_classes = [role_required(*ADMINS)]

    @transaction.atomic
    def patch(self, request, pk):
        try:
            item = StockItem.objects.select_for_update().get(pk=pk)
        except StockItem.DoesNotExist:
            raise ValidationError({"detail": "Item not found"})
        d = request.data
        if "name" in d:
            name = clean_text(d["name"], 80)
            if len(name) < 2:
                raise ValidationError({"name": "Name must be at least 2 characters"})
            if StockItem.objects.filter(name__iexact=name).exclude(pk=pk).exists():
                raise ValidationError({"name": "This stock item already exists"})
            item.name = name
        if "category" in d:
            item.category = clean_text(d["category"], 40) or "General"
        if "unit" in d:
            item.unit = clean_text(d["unit"], 10) or item.unit
        if "minimum" in d:
            item.minimum = num(d["minimum"], "minimum")
        if "cost" in d:
            item.cost = num(d["cost"], "cost")
        if "supplierId" in d:
            item.supplier = supplier_of(d["supplierId"])
        if "active" in d:
            item.active = bool(d["active"])
        item.save()
        return Response(item_json(item))


class MoveView(APIView):
    """in = stock received, out = used, waste = thrown away, adjust = counted stock (sets the new total)."""
    permission_classes = [role_required(*READERS)]

    @transaction.atomic
    def post(self, request, pk):
        try:
            item = StockItem.objects.select_for_update().get(pk=pk, active=True)
        except StockItem.DoesNotExist:
            raise ValidationError({"detail": "Item not found"})
        kind = request.data.get("kind")
        if kind not in ("in", "out", "waste", "adjust"):
            raise ValidationError({"kind": "Choose in, out, waste or adjust"})
        if kind in ("in", "adjust") and request.user.role not in ADMINS:
            raise ValidationError({"detail": "Only a manager or owner can receive stock or correct a count"})
        qty = num(request.data.get("quantity"), "quantity", allow_zero=(kind == "adjust"))
        note = clean_text(request.data.get("note"), 200)
        if kind in ("waste", "adjust") and len(note) < 3:
            raise ValidationError({"note": "Add a short reason"})
        before = item.quantity
        if kind == "in":
            delta = qty
        elif kind == "adjust":
            delta = qty - before
        else:
            delta = -qty
        if before + delta < 0:
            raise ValidationError({"quantity": f"Only {before.normalize():f} {item.unit} in stock"})
        supplier, cost = None, None
        if kind == "in":
            supplier = supplier_of(request.data.get("supplierId")) or item.supplier
            if request.data.get("cost") not in (None, ""):
                cost = num(request.data["cost"], "cost")
                item.cost = cost  # latest purchase price
        item.quantity = before + delta
        item.save()
        StockMovement.objects.create(item=item, kind=kind, quantity=delta, balance=item.quantity, note=note,
                                     supplier=supplier, cost=cost, user=request.user)
        alert_if_crossed(item, before)
        return Response(item_json(item))


class MovementsView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        qs = StockMovement.objects.select_related("item", "user", "supplier")
        if request.query_params.get("item", "").isdigit():
            qs = qs.filter(item_id=int(request.query_params["item"]))
        if request.query_params.get("kind") in ("in", "out", "waste", "adjust"):
            qs = qs.filter(kind=request.query_params["kind"])
        return Response([move_json(m) for m in qs[:200]])


class SuppliersView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        return Response([supplier_json(s) for s in Supplier.objects.filter(active=True)])

    def post(self, request):
        name = clean_text(request.data.get("name"), 80)
        if len(name) < 2:
            raise ValidationError({"name": "Name must be at least 2 characters"})
        if Supplier.objects.filter(name__iexact=name).exists():
            raise ValidationError({"name": "Supplier already exists"})
        s = Supplier.objects.create(name=name, phone=clean_text(request.data.get("phone"), 20), notes=clean_text(request.data.get("notes"), 200))
        return Response(supplier_json(s), status=201)


class SupplierDetailView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def delete(self, request, pk):
        updated = Supplier.objects.filter(pk=pk).update(active=False)
        if not updated:
            raise ValidationError({"detail": "Supplier not found"})
        return Response(status=204)


class SummaryView(APIView):
    permission_classes = [role_required(*READERS)]

    def get(self, request):
        items = list(StockItem.objects.filter(active=True))
        return Response({
            "items": len(items), "low": sum(1 for i in items if i.low and i.quantity > 0),
            "out": sum(1 for i in items if i.quantity <= 0),
            "value": float(sum((i.value for i in items), Decimal("0"))),
        })
