import datetime
import uuid

from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="Reservation",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "reference",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        help_text="Unique reservation reference shown to the guest.",
                        unique=True,
                    ),
                ),
                ("date", models.DateField(db_index=True)),
                (
                    "time",
                    models.TimeField(
                        choices=[
                            (datetime.time(12, 0), "12:00 (Lunch)"),
                            (datetime.time(13, 30), "13:30 (Lunch)"),
                            (datetime.time(15, 0), "15:00 (Lunch)"),
                            (datetime.time(17, 30), "17:30 (Dinner)"),
                            (datetime.time(19, 0), "19:00 (Dinner)"),
                            (datetime.time(20, 30), "20:30 (Dinner)"),
                        ]
                    ),
                ),
                (
                    "table_number",
                    models.PositiveSmallIntegerField(
                        choices=[
                            (1, "Table 1 (2 guests)"),
                            (2, "Table 2 (2 guests)"),
                            (3, "Table 3 (4 guests)"),
                            (4, "Table 4 (4 guests)"),
                            (5, "Table 5 (6 guests)"),
                            (6, "Table 6 (8 guests)"),
                        ]
                    ),
                ),
                ("guests", models.PositiveSmallIntegerField()),
                ("name", models.CharField(max_length=100)),
                ("email", models.EmailField(max_length=254)),
                ("notes", models.CharField(blank=True, default="", max_length=500)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
            options={
                "ordering": ["date", "time", "table_number"],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("date", "time", "table_number"),
                        name="unique_table_slot",
                    )
                ],
            },
        ),
    ]
