from django.core.management.base import BaseCommand

from staffing.models import TaskTemplate

DAILY = ["Sanitize tables before opening", "Refill water jugs", "Check restroom supplies", "Restock napkins & tissues", "Help kitchen with dish washing"]


class Command(BaseCommand):
    help = "Create the daily checklist for staff (safe to run again)"

    def handle(self, *args, **opts):
        for t in DAILY:
            TaskTemplate.objects.get_or_create(title=t, assignee=None)
        self.stdout.write("daily checklist ready")
