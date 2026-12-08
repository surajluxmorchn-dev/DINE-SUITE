from django.db import migrations, models

def rename_staff_to_admin(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    User.objects.filter(role="staff").update(role="admin")

class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial")]
    operations = [
        migrations.RunPython(rename_staff_to_admin, migrations.RunPython.noop),
        migrations.AlterField(model_name="user", name="role", field=models.CharField(
            choices=[("owner", "Owner"), ("manager", "Manager"), ("admin", "Admin"),
                     ("waiter", "Waiter"), ("kitchen", "Kitchen"), ("cashier", "Cashier")],
            default="admin", max_length=10)),
    ]
