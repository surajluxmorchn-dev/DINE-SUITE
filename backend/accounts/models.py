
from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):

    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        MANAGER = "manager", "Manager"
        ADMIN = "admin", "Admin"
        WAITER = "waiter", "Waiter"
        KITCHEN = "kitchen", "Kitchen"
        CASHIER = "cashier", "Cashier"

    role = models.CharField(
        max_length=10,
        choices=Role.choices,
        default=Role.ADMIN
    )
    phone = models.CharField(max_length=20, blank=True, default="")

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = self.Role.OWNER

        super().save(*args, **kwargs)
