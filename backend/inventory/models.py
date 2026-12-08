from decimal import Decimal

from django.conf import settings
from django.db import models
from django.utils import timezone

QTY = dict(max_digits=12, decimal_places=3)
MONEY = dict(max_digits=10, decimal_places=2)


class Supplier(models.Model):
    name = models.CharField(max_length=80, unique=True)
    phone = models.CharField(max_length=20, blank=True)
    notes = models.CharField(max_length=200, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]


class StockItem(models.Model):
    name = models.CharField(max_length=80, unique=True)
    category = models.CharField(max_length=40, default="General")
    unit = models.CharField(max_length=10, default="kg")            # kg / L / pcs ...
    quantity = models.DecimalField(default=Decimal("0"), **QTY)     # only changed through StockMovement
    minimum = models.DecimalField(default=Decimal("0"), **QTY)      # alert level
    cost = models.DecimalField(default=Decimal("0"), **MONEY)       # per unit
    supplier = models.ForeignKey(Supplier, null=True, blank=True, on_delete=models.SET_NULL, related_name="items")
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["category", "name"]

    @property
    def low(self):
        return self.quantity <= self.minimum

    @property
    def value(self):
        return (self.quantity * self.cost).quantize(Decimal("0.01"))


class StockMovement(models.Model):
    """Append-only stock history. quantity is signed (+ in, - out)."""
    class Kind(models.TextChoices):
        IN = "in"          # purchase / delivery
        OUT = "out"        # used in the kitchen
        WASTE = "waste"    # spoiled / dropped
        ADJUST = "adjust"  # stock count correction (sets the new total)

    item = models.ForeignKey(StockItem, on_delete=models.CASCADE, related_name="movements")
    kind = models.CharField(max_length=6, choices=Kind.choices)
    quantity = models.DecimalField(**QTY)
    balance = models.DecimalField(**QTY)  # stock after this movement
    note = models.CharField(max_length=200, blank=True)
    supplier = models.ForeignKey(Supplier, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    cost = models.DecimalField(null=True, blank=True, **MONEY)  # unit cost on a purchase
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]
