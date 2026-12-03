"""Django forms for validating availability queries and reservation submissions."""
from datetime import date, timedelta

from django import forms
from django.core.exceptions import ValidationError

from .constants import (
    BOOKING_WINDOW_DAYS,
    MAX_GUESTS,
    MIN_GUESTS,
    SERVICE_SLOT_MAP,
)
from .services import get_current_ist, is_slot_in_future


def _validate_booking_date(value: date, today_ist: date) -> date:
    max_date = today_ist + timedelta(days=BOOKING_WINDOW_DAYS)
    if value < today_ist:
        raise ValidationError("Reservation date cannot be in the past.")
    if value > max_date:
        raise ValidationError(
            f"Reservations can only be made up to {BOOKING_WINDOW_DAYS} days in advance."
        )
    return value


class AvailabilityForm(forms.Form):
    """Validates GET /api/availability query parameters."""

    date = forms.DateField(input_formats=["%Y-%m-%d"])
    guests = forms.IntegerField(min_value=MIN_GUESTS, max_value=MAX_GUESTS)

    def clean_date(self) -> date:
        booking_date = self.cleaned_data["date"]
        today_ist = get_current_ist().date()
        return _validate_booking_date(booking_date, today_ist)


class ReservationForm(forms.Form):
    """Validates POST /api/reservations JSON payload."""

    date = forms.DateField(input_formats=["%Y-%m-%d"])
    time = forms.CharField(max_length=10)
    guests = forms.IntegerField(min_value=MIN_GUESTS, max_value=MAX_GUESTS)
    name = forms.CharField(max_length=100, strip=True)
    email = forms.EmailField(max_length=254)
    notes = forms.CharField(max_length=500, required=False, strip=True)

    def clean_date(self) -> date:
        booking_date = self.cleaned_data["date"]
        today_ist = get_current_ist().date()
        return _validate_booking_date(booking_date, today_ist)

    def clean_time(self):
        raw_time = self.cleaned_data["time"].strip()
        if raw_time not in SERVICE_SLOT_MAP:
            allowed = ", ".join(SERVICE_SLOT_MAP.keys())
            raise ValidationError(f"Please select a valid service slot ({allowed}).")
        return SERVICE_SLOT_MAP[raw_time][0]

    def clean_name(self) -> str:
        name = self.cleaned_data["name"].strip()
        if not name:
            raise ValidationError("Full name is required.")
        return name

    def clean_email(self) -> str:
        return self.cleaned_data["email"].strip()

    def clean_notes(self) -> str:
        return (self.cleaned_data.get("notes") or "").strip()

    def clean(self):
        cleaned = super().clean()
        booking_date = cleaned.get("date")
        booking_time = cleaned.get("time")
        if booking_date and booking_time:
            if not is_slot_in_future(booking_date, booking_time):
                self.add_error(
                    "time",
                    "Selected time slot has already passed in India Standard Time.",
                )
        return cleaned
