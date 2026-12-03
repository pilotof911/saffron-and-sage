"""Reservation business logic and concurrency-safe table allocation."""
from collections import defaultdict
from datetime import date, datetime, time

from django.db import IntegrityError, transaction
from django.utils import timezone

from .constants import (
    RESTAURANT_TIMEZONE,
    SERVICE_SLOTS,
    TABLES,
)
from .models import Reservation


class NoTableAvailableError(Exception):
    """Raised when all suitable tables for a slot are already reserved."""


def get_current_ist() -> datetime:
    """Return the current timezone-aware datetime in Asia/Kolkata."""
    return timezone.now().astimezone(RESTAURANT_TIMEZONE)


def suitable_tables_for_guests(guests: int) -> list[int]:
    """Return table numbers that seat >= guests, ordered smallest-first."""
    matching = [(capacity, table_num) for table_num, capacity in TABLES if capacity >= guests]
    matching.sort()
    return [table_num for _capacity, table_num in matching]


def is_slot_in_future(booking_date: date, booking_time: time, now_ist: datetime | None = None) -> bool:
    """Return True if the slot start datetime in IST is strictly after now_ist."""
    current = now_ist or get_current_ist()
    slot_dt = datetime.combine(booking_date, booking_time, tzinfo=RESTAURANT_TIMEZONE)
    return slot_dt > current


def get_available_slots(
    booking_date: date,
    guests: int,
    now_ist: datetime | None = None,
) -> list[dict[str, str]]:
    """Return service slots on booking_date that have at least one free suitable table."""
    current = now_ist or get_current_ist()
    candidates = suitable_tables_for_guests(guests)
    if not candidates:
        return []

    booked_rows = Reservation.objects.filter(
        date=booking_date,
        table_number__in=candidates,
    ).values_list("time", "table_number")

    booked_by_time: dict[time, set[int]] = defaultdict(set)
    for slot_time, table_number in booked_rows:
        booked_by_time[slot_time].add(table_number)

    available: list[dict[str, str]] = []
    for slot_time, slot_str, label, service in SERVICE_SLOTS:
        if not is_slot_in_future(booking_date, slot_time, current):
            continue
        taken_tables = booked_by_time.get(slot_time, set())
        if any(table_num not in taken_tables for table_num in candidates):
            available.append(
                {
                    "time": slot_str,
                    "label": label,
                    "service": service,
                }
            )
    return available


def create_reservation(
    *,
    booking_date: date,
    booking_time: time,
    guests: int,
    name: str,
    email: str,
    notes: str = "",
) -> Reservation:
    """
    Allocate the smallest available suitable table and persist a Reservation.

    Uses a database transaction, row-level locking on existing slot bookings,
    and per-candidate savepoints to handle concurrent booking races safely.
    """
    candidates = suitable_tables_for_guests(guests)
    if not candidates:
        raise NoTableAvailableError("No table can accommodate the requested party size.")

    with transaction.atomic():
        taken_tables = set(
            Reservation.objects.select_for_update()
            .filter(
                date=booking_date,
                time=booking_time,
                table_number__in=candidates,
            )
            .values_list("table_number", flat=True)
        )

        remaining_candidates = [t for t in candidates if t not in taken_tables]
        for table_number in remaining_candidates:
            try:
                with transaction.atomic():
                    return Reservation.objects.create(
                        date=booking_date,
                        time=booking_time,
                        table_number=table_number,
                        guests=guests,
                        name=name,
                        email=email,
                        notes=notes,
                    )
            except IntegrityError:
                # Another concurrent transaction claimed this table first; try the next one.
                continue

    raise NoTableAvailableError(
        "No suitable table is available for the selected date, time, and party size."
    )
