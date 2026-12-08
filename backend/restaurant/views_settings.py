"""Restaurant details and bill rates. Everyone can read, only the owner can change."""
from decimal import Decimal, InvalidOperation

from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Setting
from .views import clean_text


def setting_json(c):
    return {"name": c.name, "address": c.address, "phone": c.phone, "gstin": c.gstin,
            "taxPct": float(c.tax_pct), "servicePct": float(c.service_pct)}


def pct(v, field):
    try:
        d = Decimal(str(v)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        raise ValidationError({field: "Enter a valid percentage"})
    if not 0 <= d <= 40:
        raise ValidationError({field: "Must be between 0 and 40"})
    return d


class SettingsView(APIView):
    def get(self, request):
        return Response(setting_json(Setting.get()))

    def patch(self, request):
        if request.user.role != "owner":
            raise PermissionDenied("Only the owner can change settings")
        c, d = Setting.get(), request.data
        if "name" in d:
            name = clean_text(d["name"], 80)
            if len(name) < 2:
                raise ValidationError({"name": "Restaurant name is required"})
            c.name = name
        for key, attr in (("address", "address"), ("phone", "phone"), ("gstin", "gstin")):
            if key in d:
                setattr(c, attr, clean_text(d[key], {"address": 200, "phone": 20, "gstin": 20}[key]))
        if "taxPct" in d:
            c.tax_pct = pct(d["taxPct"], "taxPct")
        if "servicePct" in d:
            c.service_pct = pct(d["servicePct"], "servicePct")
        c.save()
        return Response(setting_json(c))
