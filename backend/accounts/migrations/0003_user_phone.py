from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_admin_role")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="phone",
            field=models.CharField(blank=True, default="", max_length=20),
        ),
    ]
