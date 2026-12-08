from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("restaurant", "0005_orderitem_cancelled")]
    operations = [migrations.AlterField(
        model_name="payment", name="method",
        field=models.CharField(choices=[("cash", "Cash"), ("upi", "Upi"), ("card", "Card"), ("zomato", "Zomato"), ("swiggy", "Swiggy")], max_length=10),
    )]
