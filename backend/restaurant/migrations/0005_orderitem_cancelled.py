from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("restaurant", "0004_settings_and_bill_rates")]
    operations = [migrations.AlterField(
        model_name="orderitem", name="status",
        field=models.CharField(choices=[("pending", "Pending"), ("preparing", "Preparing"), ("ready", "Ready"), ("served", "Served"), ("cancelled", "Cancelled")], default="pending", max_length=10),
    )]
