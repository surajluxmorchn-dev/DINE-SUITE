from django.db import migrations, models


def set_existing_thresholds_to_five(apps, schema_editor):
    MenuItem = apps.get_model("restaurant", "MenuItem")
    MenuItem.objects.all().update(low_stock_threshold=5)


class Migration(migrations.Migration):
    dependencies = [("restaurant", "0008_menuitem_stock_gst_imagefile_orderitem_gst")]

    operations = [
        migrations.AlterField(
            model_name="menuitem",
            name="low_stock_threshold",
            field=models.PositiveIntegerField(default=5),
        ),
        migrations.RunPython(set_existing_thresholds_to_five, migrations.RunPython.noop),
    ]
