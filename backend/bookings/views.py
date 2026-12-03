"""HTTP API views for availability checking and reservation creation."""
import json
import secrets

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .constants import RESERVATION_DURATION_MINUTES, RESTAURANT_TIMEZONE_NAME
from .forms import AvailabilityForm, ReservationForm
from .services import NoTableAvailableError, create_reservation, get_available_slots


def _is_authorized(request: HttpRequest) -> bool:
    expected = getattr(settings, "BOOKING_API_KEY", "")
    provided = request.headers.get("X-Booking-Key", "")
    if not expected or not provided:
        return False
    return secrets.compare_digest(provided, expected)


@require_GET
def health_check(request: HttpRequest) -> JsonResponse:
    """Lightweight health check endpoint for container orchestration."""
    return JsonResponse({"status": "ok"})


@require_GET
def availability_view(request: HttpRequest) -> JsonResponse:
    """Return available service slots for a given date and party size."""
    if not _is_authorized(request):
        return JsonResponse({"error": "Unauthorized"}, status=401)

    form = AvailabilityForm(request.GET)
    if not form.is_valid():
        return JsonResponse(
            {
                "error": "Invalid availability request.",
                "errors": form.errors,
            },
            status=400,
        )

    booking_date = form.cleaned_data["date"]
    guests = form.cleaned_data["guests"]
    slots = get_available_slots(booking_date, guests)

    return JsonResponse(
        {
            "date": booking_date.isoformat(),
            "guests": guests,
            "timezone": RESTAURANT_TIMEZONE_NAME,
            "duration_minutes": RESERVATION_DURATION_MINUTES,
            "slots": slots,
        }
    )


@csrf_exempt
@require_POST
def reservations_view(request: HttpRequest) -> JsonResponse:
    """Create a table reservation and return a unique reservation reference."""
    if not _is_authorized(request):
        return JsonResponse({"error": "Unauthorized"}, status=401)

    try:
        raw_body = request.body.decode("utf-8")
        payload = json.loads(raw_body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse(
            {"error": "Request body must contain valid JSON."},
            status=400,
        )

    if not isinstance(payload, dict):
        return JsonResponse(
            {"error": "Request body must be a JSON object."},
            status=400,
        )

    form = ReservationForm(payload)
    if not form.is_valid():
        return JsonResponse(
            {
                "error": "Please review your reservation details.",
                "errors": form.errors,
            },
            status=400,
        )

    cleaned = form.cleaned_data
    try:
        reservation = create_reservation(
            booking_date=cleaned["date"],
            booking_time=cleaned["time"],
            guests=cleaned["guests"],
            name=cleaned["name"],
            email=cleaned["email"],
            notes=cleaned["notes"],
        )
    except NoTableAvailableError as exc:
        return JsonResponse({"error": str(exc)}, status=409)

    return JsonResponse(
        {
            "reference": str(reservation.reference),
            "date": reservation.date.isoformat(),
            "time": reservation.time.strftime("%H:%M"),
            "guests": reservation.guests,
            "table_number": reservation.table_number,
            "name": reservation.name,
            "email": reservation.email,
            "notes": reservation.notes,
            "timezone": RESTAURANT_TIMEZONE_NAME,
            "duration_minutes": RESERVATION_DURATION_MINUTES,
        },
        status=201,
    )
