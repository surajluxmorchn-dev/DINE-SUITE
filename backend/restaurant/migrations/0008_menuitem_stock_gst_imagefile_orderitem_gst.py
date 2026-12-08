from decimal import Decimal
from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("restaurant", "0007_table_reservation_alerted")]
    operations = [
        migrations.AddField(model_name="menuitem", name="image_file", field=models.ImageField(blank=True, null=True, upload_to="menu/")),
        migrations.AddField(model_name="menuitem", name="stock_count", field=models.PositiveIntegerField(default=80)),
        migrations.AddField(model_name="menuitem", name="low_stock_threshold", field=models.PositiveIntegerField(default=10)),
        migrations.AddField(model_name="menuitem", name="gst_pct", field=models.DecimalField(decimal_places=2, default=Decimal("5"), max_digits=5)),
        migrations.AddField(model_name="orderitem", name="gst_pct", field=models.DecimalField(decimal_places=2, default=Decimal("5"), max_digits=5)),
    ]
