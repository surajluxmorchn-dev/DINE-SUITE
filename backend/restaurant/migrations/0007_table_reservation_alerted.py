from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("restaurant", "0006_payment_platform_methods")]
    operations = [migrations.AddField(
        model_name="table", name="reservation_alerted",
        field=models.BooleanField(default=False),
    )]
