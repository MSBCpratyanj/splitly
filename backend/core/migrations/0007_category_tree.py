from django.db import migrations

RENAMED = {"groceries": "food/groceries"}


def forwards(apps, schema_editor):
    Expense = apps.get_model("core", "Expense")
    for old, new in RENAMED.items():
        Expense.objects.filter(category=old).update(category=new)


def backwards(apps, schema_editor):
    Expense = apps.get_model("core", "Expense")
    for old, new in RENAMED.items():
        Expense.objects.filter(category=new).update(category=old)


class Migration(migrations.Migration):
    dependencies = [("core", "0006_round5")]
    operations = [migrations.RunPython(forwards, backwards)]
