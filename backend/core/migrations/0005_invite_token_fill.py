import secrets

from django.db import migrations, models

import core.models


def fill_tokens(apps, schema_editor):
    Group = apps.get_model("core", "Group")
    for g in Group.objects.filter(invite_token__isnull=True):
        g.invite_token = secrets.token_urlsafe(32)
        g.save(update_fields=["invite_token"])


class Migration(migrations.Migration):
    dependencies = [("core", "0004_round3")]

    operations = [
        migrations.RunPython(fill_tokens, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="group",
            name="invite_token",
            field=models.CharField(default=core.models.new_invite_token, max_length=43, unique=True),
        ),
    ]
