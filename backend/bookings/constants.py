"""Domain constants for Saffron & Sage restaurant table reservations."""
from datetime import time
from zoneinfo import ZoneInfo

RESTAURANT_TIMEZONE = ZoneInfo("Asia/Kolkata")
RESTAURANT_TIMEZONE_NAME = "Asia/Kolkata"

MIN_GUESTS = 1
MAX_GUESTS = 8
RESERVATION_DURATION_MINUTES = 90
BOOKING_WINDOW_DAYS = 90

# (table_number, capacity)
TABLES: tuple[tuple[int, int], ...] = (
    (1, 2),
    (2, 2),
    (3, 4),
    (4, 4),
    (5, 6),
    (6, 8),
)

TABLE_CAPACITIES: dict[int, int] = dict(TABLES)
TABLE_NUMBER_CHOICES: tuple[tuple[int, str], ...] = tuple(
    (num, f"Table {num} ({cap} guests)") for num, cap in TABLES
)

# (time_obj, 24h_str, display_label, service_period)
SERVICE_SLOTS: tuple[tuple[time, str, str, str], ...] = (
    (time(12, 0), "12:00", "12:00 PM", "Lunch"),
    (time(13, 30), "13:30", "1:30 PM", "Lunch"),
    (time(15, 0), "15:00", "3:00 PM", "Lunch"),
    (time(17, 30), "17:30", "5:30 PM", "Dinner"),
    (time(19, 0), "19:00", "7:00 PM", "Dinner"),
    (time(20, 30), "20:30", "8:30 PM", "Dinner"),
)

SERVICE_SLOT_MAP: dict[str, tuple[time, str, str]] = {
    slot_str: (slot_time, label, service)
    for slot_time, slot_str, label, service in SERVICE_SLOTS
}

SERVICE_TIME_CHOICES: tuple[tuple[time, str], ...] = tuple(
    (slot_time, f"{slot_str} ({service})")
    for slot_time, slot_str, _label, service in SERVICE_SLOTS
)
