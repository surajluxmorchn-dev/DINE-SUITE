from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.db import models
from django.utils import timezone

MONEY = dict(max_digits=10, decimal_places=2)
PAISE = Decimal("0.01")


def gst_breakdown(items):
    rates = {}
    for item in items:
        row = rates.setdefault(item.gst_pct, {"gstPct": item.gst_pct, "taxable": Decimal("0"), "tax": Decimal("0")})
        row["taxable"] += item.line_total
        row["tax"] += item.gst_amount
    return [rates[rate] for rate in sorted(rates)]


def effective_gst_pct(subtotal, tax):
    return (tax * 100 / subtotal).quantize(PAISE, rounding=ROUND_HALF_UP) if subtotal else Decimal("0")


class Setting(models.Model):
    """Restaurant details and bill rates. One row only (use Setting.get())."""
    name = models.CharField(max_length=80, default="Lux Cafe")
    address = models.CharField(max_length=200, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    gstin = models.CharField(max_length=20, blank=True)
    tax_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("5"))
    service_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("5"))

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1, defaults=dict(
            tax_pct=Decimal(str(settings.TAX_PCT)), service_pct=Decimal(str(settings.SERVICE_CHARGE_PCT))))
        return obj


class MenuItem(models.Model):
    name = models.CharField(max_length=100, unique=True)
    category = models.CharField(max_length=40)
    price = models.DecimalField(**MONEY)
    icon = models.CharField(max_length=8, blank=True)
    available = models.BooleanField(default=True)
    unavailable_reason = models.CharField(max_length=100, blank=True)
    station = models.CharField(max_length=20, default="main")      # grill / main / breakfast / beverage / dessert
    prep_minutes = models.PositiveSmallIntegerField(default=10)    # kitchen target time
    variants = models.JSONField(default=list, blank=True)          # [{"name": "Large", "price": 80}]
    addons = models.JSONField(default=list, blank=True)            # [{"name": "Extra Cheese", "price": 50}]
    description = models.CharField(max_length=200, blank=True)
    image_url = models.CharField(max_length=300, blank=True)  # legacy external image URL
    image_file = models.ImageField(upload_to="menu/", blank=True, null=True)
    stock_count = models.PositiveIntegerField(default=80)
    low_stock_threshold = models.PositiveIntegerField(default=5)
    gst_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("5"))
    archived = models.BooleanField(default=False)                  # "deleted" from the menu, old bills keep working

    class Meta:
        ordering = ["category", "name"]

    def __str__(self):
        return self.name


class Table(models.Model):
    """A physical table. 'Occupied' and 'billing pending' are not stored: they come from the running order."""
    class Status(models.TextChoices):
        AVAILABLE = "available"
        RESERVED = "reserved"
        CLEANING = "cleaning"
        OUT_OF_SERVICE = "out_of_service"

    number = models.PositiveSmallIntegerField(unique=True)
    seats = models.PositiveSmallIntegerField(default=4)
    floor = models.CharField(max_length=40, default="Ground Floor")
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.AVAILABLE)
    reserved_for = models.CharField(max_length=80, blank=True)
    reserved_at = models.CharField(max_length=20, blank=True)  # local datetime, e.g. "2026-12-05T19:30"
    reservation_alerted = models.BooleanField(default=False)

    class Meta:
        ordering = ["number"]


class Order(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft"          # saved by the waiter, not sent to the kitchen yet
        NEW = "new"
        ACCEPTED = "accepted"
        PREPARING = "preparing"
        READY = "ready"
        SERVED = "served"
        PAID = "paid"
        CANCELLED = "cancelled"

    class Type(models.TextChoices):
        DINE_IN = "dine_in"
        TAKEAWAY = "takeaway"
        DELIVERY = "delivery"

    table = models.PositiveSmallIntegerField(null=True, blank=True)  # empty for takeaway / delivery
    order_type = models.CharField(max_length=10, choices=Type.choices, default=Type.DINE_IN)
    waiter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="orders", null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.NEW)
    guests = models.PositiveSmallIntegerField(default=1)
    customer_name = models.CharField(max_length=80, blank=True)
    customer_phone = models.CharField(max_length=20, blank=True)
    delivery_address = models.CharField(max_length=200, blank=True)
    notes = models.CharField(max_length=200, blank=True)             # note for the whole kitchen ticket
    combined_with = models.JSONField(default=list, blank=True)       # extra table numbers joined to this order
    bill_requested = models.BooleanField(default=False)
    bill_note = models.CharField(max_length=200, blank=True)
    bill_requested_at = models.DateTimeField(null=True, blank=True)
    on_hold = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    accepted_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    ready_at = models.DateTimeField(null=True, blank=True)
    served_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["id"]

    @property
    def code(self):
        return f"ORD-{10000 + self.pk}"

    @property
    def kot(self):
        return 1000 + self.pk


class OrderItem(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending"
        PREPARING = "preparing"
        READY = "ready"
        SERVED = "served"
        CANCELLED = "cancelled"

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    menu_item = models.ForeignKey(MenuItem, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)  # snapshot, so later menu edits don't change old bills
    price = models.DecimalField(**MONEY)     # snapshot of the unit price (base + variant + add-ons)
    gst_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("5"))
    qty = models.PositiveSmallIntegerField()
    note = models.CharField(max_length=200, blank=True)      # "less spicy, no onion"
    variant = models.CharField(max_length=40, blank=True)    # "Large"
    addons = models.JSONField(default=list, blank=True)      # [{"name": ..., "price": ...}] snapshot
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    station = models.CharField(max_length=20, default="main")  # snapshot
    target_min = models.PositiveSmallIntegerField(default=10)  # snapshot of the prep target
    started_at = models.DateTimeField(null=True, blank=True)
    ready_at = models.DateTimeField(null=True, blank=True)
    served_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["id"]

    @property
    def line_total(self):
        return self.price * self.qty

    @property
    def gst_amount(self):
        return (self.line_total * self.gst_pct / 100).quantize(PAISE, rounding=ROUND_HALF_UP)

    @property
    def line_total_with_gst(self):
        return self.line_total + self.gst_amount


class Bill(models.Model):
    class Status(models.TextChoices):
        OPEN = "open"
        PAID = "paid"
        CANCELLED = "cancelled"

    order = models.OneToOneField(Order, on_delete=models.PROTECT, related_name="bill")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    discount = models.DecimalField(default=Decimal("0"), **MONEY)
    created_at = models.DateTimeField(default=timezone.now)
    paid_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    payment_note = models.CharField(max_length=300, blank=True)
    # the rates this bill was made with: changing Settings later never changes old bills
    tax_pct = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    service_pct = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)

    class Meta:
        ordering = ["-id"]

    def save(self, *args, **kwargs):
        if self.pk is None and (self.tax_pct is None or self.service_pct is None):
            cfg = Setting.get()
            self.tax_pct = cfg.tax_pct if self.tax_pct is None else self.tax_pct
            self.service_pct = cfg.service_pct if self.service_pct is None else self.service_pct
        super().save(*args, **kwargs)

    @property
    def rate_tax(self):
        return self.tax_pct if self.tax_pct is not None else Decimal(str(settings.TAX_PCT))

    @property
    def rate_service(self):
        return self.service_pct if self.service_pct is not None else Decimal(str(settings.SERVICE_CHARGE_PCT))

    @property
    def number(self):
        return f"INV-{self.created_at:%y%m}-{self.pk:03d}"

    # ---- amounts: always computed from the order, so they can never drift ----
    @property
    def items_total(self):
        return sum((i.line_total for i in self.order.items.all()), Decimal("0"))

    @property
    def service_charge(self):
        return (self.items_total * self.rate_service / 100).quantize(Decimal("0.01"))

    @property
    def subtotal(self):
        return self.items_total + self.service_charge

    @property
    def tax(self):
        rows = self.order.items.all()
        return sum((i.gst_amount for i in rows), Decimal("0"))

    @property
    def gst_rates(self):
        return gst_breakdown(self.order.items.all())

    @property
    def effective_gst_pct(self):
        return effective_gst_pct(self.items_total, self.tax)

    @property
    def total(self):
        return max(self.subtotal + self.tax - self.discount, Decimal("0"))


class Payment(models.Model):
    class Method(models.TextChoices):
        CASH = "cash"
        UPI = "upi"
        CARD = "card"
        ZOMATO = "zomato"
        SWIGGY = "swiggy"

    bill = models.ForeignKey(Bill, on_delete=models.PROTECT, related_name="payments")
    method = models.CharField(max_length=10, choices=Method.choices)
    amount = models.DecimalField(**MONEY)          # negative on a reversal row
    reference = models.CharField(max_length=60, blank=True)
    is_draft = models.BooleanField(default=False)  # saved but not yet recorded
    is_reversal = models.BooleanField(default=False)
    received_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["id"]


class AuditEntry(models.Model):
    """Append-only history. Never edited or deleted by the API."""
    bill = models.ForeignKey(Bill, on_delete=models.PROTECT, related_name="audit")
    action = models.CharField(max_length=30)  # payment_recorded / bill_cancelled
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    authorized_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    reason = models.CharField(max_length=300, blank=True)
    amount = models.DecimalField(default=Decimal("0"), **MONEY)
    refund_method = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]


class OrderEvent(models.Model):
    """Append-only timeline of an order (placed, accepted, ready, transferred ...)."""
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="events")
    action = models.CharField(max_length=30)
    detail = models.CharField(max_length=300, blank=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["id"]


class Notification(models.Model):
    """Sent to one user (order's waiter) or to everyone with a role (kitchen, cashier ...)."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    role = models.CharField(max_length=10, blank=True)
    order = models.ForeignKey(Order, null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=20)  # new_order / ready / bill_request / unavailable / transfer / hold
    message = models.CharField(max_length=200)
    read = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]


class MenuChange(models.Model):
    """Who changed which menu field (price, name, availability ...). Never edited."""
    item_name = models.CharField(max_length=100)
    field = models.CharField(max_length=20)
    old = models.CharField(max_length=200, blank=True)
    new = models.CharField(max_length=200, blank=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]
