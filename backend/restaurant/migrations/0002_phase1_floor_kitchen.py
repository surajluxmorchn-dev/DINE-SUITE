import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("restaurant", "0001_initial"),
    ]

    operations = [
        # ---- menu: kitchen station, prep target, sizes and add-ons
        migrations.AddField("menuitem", "unavailable_reason", models.CharField(blank=True, max_length=100)),
        migrations.AddField("menuitem", "station", models.CharField(default="main", max_length=20)),
        migrations.AddField("menuitem", "prep_minutes", models.PositiveSmallIntegerField(default=10)),
        migrations.AddField("menuitem", "variants", models.JSONField(blank=True, default=list)),
        migrations.AddField("menuitem", "addons", models.JSONField(blank=True, default=list)),

        # ---- tables
        migrations.CreateModel(
            name="Table",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("number", models.PositiveSmallIntegerField(unique=True)),
                ("seats", models.PositiveSmallIntegerField(default=4)),
                ("floor", models.CharField(default="Ground Floor", max_length=40)),
                ("status", models.CharField(
                    choices=[("available", "Available"), ("reserved", "Reserved"), ("cleaning", "Cleaning"),
                             ("out_of_service", "Out Of Service")], default="available", max_length=15)),
                ("reserved_for", models.CharField(blank=True, max_length=80)),
                ("reserved_at", models.CharField(blank=True, max_length=20)),
            ],
            options={"ordering": ["number"]},
        ),

        # ---- orders
        migrations.AlterField("order", "table", models.PositiveSmallIntegerField(blank=True, null=True)),
        migrations.AlterField("order", "status", models.CharField(
            choices=[("draft", "Draft"), ("new", "New"), ("accepted", "Accepted"), ("preparing", "Preparing"),
                     ("ready", "Ready"), ("served", "Served"), ("paid", "Paid"), ("cancelled", "Cancelled")],
            default="new", max_length=10)),
        migrations.AddField("order", "order_type", models.CharField(
            choices=[("dine_in", "Dine In"), ("takeaway", "Takeaway"), ("delivery", "Delivery")],
            default="dine_in", max_length=10)),
        migrations.AddField("order", "customer_phone", models.CharField(blank=True, max_length=20)),
        migrations.AddField("order", "delivery_address", models.CharField(blank=True, max_length=200)),
        migrations.AddField("order", "notes", models.CharField(blank=True, max_length=200)),
        migrations.AddField("order", "combined_with", models.JSONField(blank=True, default=list)),
        migrations.AddField("order", "bill_requested", models.BooleanField(default=False)),
        migrations.AddField("order", "bill_note", models.CharField(blank=True, max_length=200)),
        migrations.AddField("order", "bill_requested_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("order", "on_hold", models.BooleanField(default=False)),
        migrations.AddField("order", "accepted_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("order", "started_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("order", "ready_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("order", "served_at", models.DateTimeField(blank=True, null=True)),

        # ---- order items: the same dish can now appear twice with different notes
        migrations.AlterUniqueTogether(name="orderitem", unique_together=set()),
        migrations.AddField("orderitem", "note", models.CharField(blank=True, max_length=200)),
        migrations.AddField("orderitem", "variant", models.CharField(blank=True, max_length=40)),
        migrations.AddField("orderitem", "addons", models.JSONField(blank=True, default=list)),
        migrations.AddField("orderitem", "status", models.CharField(
            choices=[("pending", "Pending"), ("preparing", "Preparing"), ("ready", "Ready"), ("served", "Served")],
            default="pending", max_length=10)),
        migrations.AddField("orderitem", "station", models.CharField(default="main", max_length=20)),
        migrations.AddField("orderitem", "target_min", models.PositiveSmallIntegerField(default=10)),
        migrations.AddField("orderitem", "started_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("orderitem", "ready_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("orderitem", "served_at", models.DateTimeField(blank=True, null=True)),

        # ---- timeline + notifications
        migrations.CreateModel(
            name="OrderEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("action", models.CharField(max_length=30)),
                ("detail", models.CharField(blank=True, max_length=300)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("actor", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                                            related_name="+", to=settings.AUTH_USER_MODEL)),
                ("order", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="events",
                                            to="restaurant.order")),
            ],
            options={"ordering": ["id"]},
        ),
        migrations.CreateModel(
            name="Notification",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("role", models.CharField(blank=True, max_length=10)),
                ("kind", models.CharField(max_length=20)),
                ("message", models.CharField(max_length=200)),
                ("read", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("order", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE,
                                            related_name="+", to="restaurant.order")),
                ("user", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE,
                                           related_name="+", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-id"]},
        ),
    ]
