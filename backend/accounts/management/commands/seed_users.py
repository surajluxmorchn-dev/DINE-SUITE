from django.core.management.base import BaseCommand

from accounts.models import User


class Command(BaseCommand):
    help = "Create demo users: username=<role>, password=<Role>@123"

    def handle(self, *args, **opts):
        for role, label in User.Role.choices:
            if not User.objects.filter(username=role).exists():
                User.objects.create_user(username=role, password=f"{label}@123", first_name=label, role=role)
                self.stdout.write(f"created {role} / {label}@123")
            else:
                self.stdout.write(f"{role} already exists")
