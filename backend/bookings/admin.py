from django.contrib import admin

from .models import Reservation


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    """Admin configuration enabling staff to inspect, search, filter, and release bookings."""

    list_display = (
        "reference",
        "date",
        "time",
        "table_number",
        "guests",
        "name",
        "email",
        "created_at",
    )
    list_filter = ("date", "time", "table_number")
    search_fields = ("name", "email", "reference")
    readonly_fields = ("reference", "created_at")
    ordering = ("-date", "time", "table_number")
    list_per_page = 25
