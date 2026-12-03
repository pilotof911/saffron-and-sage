import uuid

from django.db import models
from django.db.models import UniqueConstraint

from .constants import SERVICE_TIME_CHOICES, TABLE_NUMBER_CHOICES


class Reservation(models.Model):
    """Represents a confirmed table reservation at Saffron & Sage."""

    reference = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
        help_text="Unique reservation reference shown to the guest.",
    )
    date = models.DateField(db_index=True)
    time = models.TimeField(choices=SERVICE_TIME_CHOICES)
    table_number = models.PositiveSmallIntegerField(choices=TABLE_NUMBER_CHOICES)
    guests = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=100)
    email = models.EmailField(max_length=254)
    notes = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date", "time", "table_number"]
        constraints = [
            UniqueConstraint(
                fields=["date", "time", "table_number"],
                name="unique_table_slot",
            )
        ]

    def __str__(self) -> str:
        return f"{self.date} {self.time.strftime('%H:%M')} — Table {self.table_number} ({self.name})"
