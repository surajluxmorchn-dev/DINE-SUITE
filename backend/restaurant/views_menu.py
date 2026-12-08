"""Menu & Pricing: manager / owner add, edit, price, hide and archive dishes."""
from decimal import Decimal, InvalidOperation
import json

from django.db import transaction
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import role_required

from .models import MenuChange, MenuItem
from .views import clean_text, menu_json, ms

ADMINS = ("manager", "owner")
STATIONS = ("grill", "main", "breakfast", "beverage", "dessert")
MAX_PRICE = Decimal("100000")


def price_of(v, field):
    try:
        d = Decimal(str(v)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        raise ValidationError({field: "Enter a valid price"})
    if d < 0 or d > MAX_PRICE:
        raise ValidationError({field: "Price is out of range"})
    return d


def options(raw, field):
    """Sizes / add-ons: [{name, price}] -> cleaned list."""
    if raw in (None, ""):
        return []
    if not isinstance(raw, list) or len(raw) > 10:
        raise ValidationError({field: "Up to 10 options"})
    out, seen = [], set()
    for o in raw:
        name = clean_text(o.get("name") if isinstance(o, dict) else "", 40)
        if not name:
            raise ValidationError({field: "Every option needs a name"})
        if name.lower() in seen:
            raise ValidationError({field: f"'{name}' is listed twice"})
        seen.add(name.lower())
        out.append({"name": name, "price": float(price_of(o.get("price", 0), field))})
    return out


def parse(data, item=None):
    """Validate the posted fields. Only fields that were sent are returned (so PATCH works)."""
    data = {key: data.get(key) for key in data.keys()}
    out = {}
    for key in ("variants", "addons"):
        if isinstance(data.get(key), str):
            try: data[key] = json.loads(data[key])
            except Exception: raise ValidationError({key: "Invalid options data"})
    if "name" in data or item is None:
        name = clean_text(data.get("name"), 100)
        if len(name) < 2:
            raise ValidationError({"name": "Name must be at least 2 characters"})
        dup = MenuItem.objects.filter(name__iexact=name)
        if item:
            dup = dup.exclude(pk=item.pk)
        if dup.exists():
            raise ValidationError({"name": "A dish with this name already exists"})
        out["name"] = name
    if "category" in data or item is None:
        cat = clean_text(data.get("category"), 40)
        if len(cat) < 2:
            raise ValidationError({"category": "Choose or type a category"})
        out["category"] = cat
    if "price" in data or item is None:
        out["price"] = price_of(data.get("price"), "price")
    if "icon" in data:
        out["icon"] = clean_text(data.get("icon"), 8)
    if "station" in data or item is None:
        st = data.get("station", "main")
        if st not in STATIONS:
            raise ValidationError({"station": f"Station must be one of: {', '.join(STATIONS)}"})
        out["station"] = st
    if "prepMinutes" in data:
        try:
            pm = int(data["prepMinutes"])
        except (TypeError, ValueError):
            pm = 0
        if not 1 <= pm <= 180:
            raise ValidationError({"prepMinutes": "Prep time must be 1-180 minutes"})
        out["prep_minutes"] = pm
    if "variants" in data:
        out["variants"] = options(data["variants"], "variants")
    if "addons" in data:
        out["addons"] = options(data["addons"], "addons")
    if "description" in data:
        out["description"] = clean_text(data["description"], 200)
    if "image" in data and not hasattr(data.get("image"), "read"):
        url = str(data["image"] or "").strip()[:300]
        if url and not url.lower().startswith(("http://", "https://")):
            raise ValidationError({"image": "Choose an image file; external links are not required"})
        out["image_url"] = url
    if hasattr(data.get("image"), "read"):
        out["image_file"] = data["image"]
    if "stock" in data or item is None:
        try: stock = int(data.get("stock", 80))
        except (TypeError, ValueError): stock = -1
        if not 0 <= stock <= 100000: raise ValidationError({"stock": "Stock must be between 0 and 100000"})
        out["stock_count"] = stock
        if stock == 0:
            out["available"] = False
            out["unavailable_reason"] = "Out of stock"
    if "lowStockThreshold" in data:
        try: threshold = int(data["lowStockThreshold"])
        except (TypeError, ValueError): threshold = -1
        if not 0 <= threshold <= 100000: raise ValidationError({"lowStockThreshold": "Invalid low stock threshold"})
        out["low_stock_threshold"] = threshold
    if "gstPct" in data or item is None:
        try: gst = Decimal(str(data.get("gstPct", 5)))
        except Exception: raise ValidationError({"gstPct": "Enter a valid GST percentage"})
        if not Decimal("0") <= gst <= Decimal("40"): raise ValidationError({"gstPct": "GST must be 0-40%"})
        out["gst_pct"] = gst
    if "available" in data:
        out["available"] = bool(data["available"])
        out["unavailable_reason"] = "" if out["available"] else clean_text(data.get("reason"), 100) or "Hidden by manager"
    return out


def record(item, before, actor):
    for field, label in (("name", "name"), ("category", "category"), ("price", "price"), ("available", "available")):
        old, new = before[field], getattr(item, field)
        if str(old) != str(new):
            MenuChange.objects.create(item_name=item.name, field=label, old=str(old), new=str(new), actor=actor)


def admin_json(m):
    return {**menu_json(m), "archived": m.archived}


class MenuAdminView(APIView):
    permission_classes = [role_required(*ADMINS)]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        qs = MenuItem.objects.all() if request.query_params.get("archived") == "1" else MenuItem.objects.filter(archived=False)
        return Response([admin_json(m) for m in qs])

    @transaction.atomic
    def post(self, request):
        item = MenuItem.objects.create(**parse(request.data))
        MenuChange.objects.create(item_name=item.name, field="created", new=str(item.price), actor=request.user)
        return Response(admin_json(item), status=201)


class MenuAdminDetailView(APIView):
    permission_classes = [role_required(*ADMINS)]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_item(self, pk):
        try:
            return MenuItem.objects.get(pk=pk)
        except MenuItem.DoesNotExist:
            raise ValidationError({"detail": "Dish not found"})

    @transaction.atomic
    def patch(self, request, pk):
        item = self.get_item(pk)
        before = {f: getattr(item, f) for f in ("name", "category", "price", "available")}
        was_archived = item.archived
        for k, v in parse(request.data, item).items():
            setattr(item, k, v)
        if "archived" in request.data:
            item.archived = bool(request.data["archived"])
            if item.archived:
                item.available = False
                item.unavailable_reason = "Removed from menu"
            MenuChange.objects.create(item_name=item.name, field="archived", old=str(was_archived), new=str(item.archived), actor=request.user)
        item.save()
        record(item, before, request.user)
        return Response(admin_json(item))

    @transaction.atomic
    def delete(self, request, pk):
        """Archive, never hard delete: old orders and bills still point at the dish."""
        item = self.get_item(pk)
        item.archived, item.available, item.unavailable_reason = True, False, "Removed from menu"
        item.save()
        MenuChange.objects.create(item_name=item.name, field="archived", new="True", actor=request.user)
        return Response(status=204)


class MenuChangesView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        return Response([{"id": c.id, "item": c.item_name, "field": c.field, "old": c.old, "new": c.new,
                          "by": (c.actor.first_name or c.actor.username) if c.actor else "", "at": ms(c.created_at)}
                         for c in MenuChange.objects.select_related("actor")[:100]])
