from decimal import Decimal

from django.core.management.base import BaseCommand

from restaurant.models import MenuItem

SIZE = [{"name": "Regular", "price": 0}, {"name": "Large", "price": 60}]
CHEESE = [{"name": "Extra Cheese", "price": 40}]
SPICE = [{"name": "Extra Spicy", "price": 0}]
SUGAR = [{"name": "Extra Sugar", "price": 0}]

# name, category, price, icon, station, prep minutes, variants, add-ons
MENU = [
    ("Paneer Tikka", "Starters", 220, "🧀", "grill", 12, [], SPICE), ("Chicken 65", "Starters", 240, "🍗", "grill", 12, [], SPICE),
    ("Veg Spring Roll", "Starters", 160, "🥟", "main", 10, [], []),
    ("Chicken Biryani", "Mains", 280, "🍛", "main", 15, [{"name": "Regular", "price": 0}, {"name": "Large", "price": 90}], [{"name": "Extra Raita", "price": 30}, {"name": "Boiled Egg", "price": 20}]),
    ("Veg Meals", "Mains", 180, "🍱", "main", 10, [], []), ("Butter Naan", "Mains", 45, "🫓", "grill", 6, [], [{"name": "Extra Butter", "price": 10}]),
    ("Paneer Butter Masala", "Mains", 260, "🥘", "main", 14, [], CHEESE), ("Parotta (2)", "Mains", 50, "🥞", "main", 8, [], []),
    ("Masala Dosa", "Breakfast", 120, "🥞", "breakfast", 8, [], [{"name": "Extra Chutney", "price": 10}]),
    ("Idli Vada", "Breakfast", 90, "🍚", "breakfast", 6, [], []), ("Poori Masala", "Breakfast", 110, "🫓", "breakfast", 8, [], []),
    ("Gulab Jamun", "Desserts", 80, "🍮", "dessert", 4, [], []), ("Ice Cream", "Desserts", 90, "🍨", "dessert", 3, [], []),
    ("Filter Coffee", "Drinks", 40, "☕", "beverage", 4, [], SUGAR), ("Fresh Lime Soda", "Drinks", 60, "🍋", "beverage", 4, [], SUGAR),
    ("Iced Latte", "Drinks", 250, "🧋", "beverage", 5, SIZE, [{"name": "Vanilla Syrup", "price": 30}, {"name": "Oat Milk", "price": 40}]),
]


class Command(BaseCommand):
    help = "Create the demo menu (safe to run again)"

    def handle(self, *args, **opts):
        for name, cat, price, icon, station, prep, variants, addons in MENU:
            m, made = MenuItem.objects.get_or_create(name=name, defaults=dict(
                category=cat, price=Decimal(price), icon=icon, station=station, prep_minutes=prep, variants=variants, addons=addons))
            if not made and m.station == "main" and not m.variants and not m.addons:
                # menu created before phase 1: fill the new fields only
                MenuItem.objects.filter(pk=m.pk).update(station=station, prep_minutes=prep, variants=variants, addons=addons)
            self.stdout.write(("created " if made else "exists  ") + name)
