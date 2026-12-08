from decimal import Decimal

from django.core.management.base import BaseCommand

from inventory.models import StockItem, Supplier

SUPPLIERS = [("Fresh Farm Veggies", "9876500001"), ("Sri Meat Traders", "9876500002"), ("Daily Dairy", "9876500003"), ("Annapoorna Provisions", "9876500004")]
# name, category, unit, qty, minimum, cost, supplier
STOCK = [
    ("Basmati Rice", "Grains", "kg", 42, 20, 95, "Annapoorna Provisions"), ("Chicken", "Meat", "kg", 9, 15, 210, "Sri Meat Traders"),
    ("Paneer", "Dairy", "kg", 14, 8, 320, "Daily Dairy"), ("Cooking Oil", "Grocery", "L", 6, 10, 140, "Annapoorna Provisions"),
    ("Milk", "Dairy", "L", 30, 12, 56, "Daily Dairy"), ("Onion", "Vegetables", "kg", 25, 10, 35, "Fresh Farm Veggies"),
    ("Tomato", "Vegetables", "kg", 18, 10, 30, "Fresh Farm Veggies"), ("Coffee Powder", "Grocery", "kg", 4, 2, 620, "Annapoorna Provisions"),
]


class Command(BaseCommand):
    help = "Create demo suppliers and stock items (safe to run again)"

    def handle(self, *args, **opts):
        sup = {n: Supplier.objects.get_or_create(name=n, defaults=dict(phone=p))[0] for n, p in SUPPLIERS}
        for name, cat, unit, qty, mn, cost, s in STOCK:
            StockItem.objects.get_or_create(name=name, defaults=dict(category=cat, unit=unit, quantity=Decimal(qty), minimum=Decimal(mn), cost=Decimal(cost), supplier=sup[s]))
        self.stdout.write("inventory ready")
