from django.conf import settings
from django.core.management.base import BaseCommand

from restaurant.models import Table


class Command(BaseCommand):
    help = "Create the demo floor (TABLE_COUNT tables) when there are no tables yet. Safe to run again."

    def handle(self, *args, **opts):
        if Table.objects.exists():
            self.stdout.write("tables already exist")
            return
        Table.objects.bulk_create([
            Table(number=n, seats=6 if (n - 1) % 3 == 0 else (2 if (n - 1) % 2 else 4),
                  floor="Ground Floor" if n <= 6 else "Terrace")
            for n in range(1, settings.TABLE_COUNT + 1)
        ])
        self.stdout.write("tables ready")
