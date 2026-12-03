"""Comprehensive tests for Saffron & Sage booking logic, APIs, DB constraints, and admin."""
import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.urls import reverse

from .constants import BOOKING_WINDOW_DAYS, RESTAURANT_TIMEZONE
from .models import Reservation
from .services import get_current_ist

TEST_API_KEY = "test-booking-secret-key"


@override_settings(BOOKING_API_KEY=TEST_API_KEY)
class BookingAPITests(TestCase):
    """Tests availability checking, reservation creation, validation, and allocation."""

    def setUp(self):
        self.client = Client()
        self.headers = {"HTTP_X_BOOKING_KEY": TEST_API_KEY}
        self.future_date = (get_current_ist().date() + timedelta(days=3)).isoformat()

    def _post_reservation(self, payload: dict, include_key: bool = True):
        headers = self.headers if include_key else {}
        return self.client.post(
            "/api/reservations",
            data=json.dumps(payload),
            content_type="application/json",
            **headers,
        )

    def test_requires_booking_api_key(self):
        res_avail = self.client.get(f"/api/availability?date={self.future_date}&guests=2")
        self.assertEqual(res_avail.status_code, 401)

        res_book = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 2,
                "name": "Aarav Mehta",
                "email": "aarav@example.com",
                "notes": "",
            },
            include_key=False,
        )
        self.assertEqual(res_book.status_code, 401)

    def test_availability_returns_all_six_slots_for_future_date(self):
        res = self.client.get(
            f"/api/availability?date={self.future_date}&guests=2",
            **self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["timezone"], "Asia/Kolkata")
        self.assertEqual(
            [slot["time"] for slot in data["slots"]],
            ["12:00", "13:30", "15:00", "17:30", "19:00", "20:30"],
        )

    def test_availability_filters_past_ist_slots_for_today(self):
        fake_now = datetime(2026, 12, 10, 14, 15, tzinfo=RESTAURANT_TIMEZONE)
        with patch("bookings.forms.get_current_ist", return_value=fake_now), patch(
            "bookings.services.get_current_ist", return_value=fake_now
        ):
            res = self.client.get(
                "/api/availability?date=2026-12-10&guests=2",
                **self.headers,
            )
        self.assertEqual(res.status_code, 200)
        times = [slot["time"] for slot in res.json()["slots"]]
        self.assertEqual(times, ["15:00", "17:30", "19:00", "20:30"])

    def test_invalid_date_and_guest_counts_return_400(self):
        today = get_current_ist().date()
        past = (today - timedelta(days=1)).isoformat()
        too_far = (today + timedelta(days=BOOKING_WINDOW_DAYS + 1)).isoformat()

        for query in [
            f"date={past}&guests=2",
            f"date={too_far}&guests=2",
            "date=not-a-date&guests=2",
            f"date={self.future_date}&guests=0",
            f"date={self.future_date}&guests=9",
        ]:
            res = self.client.get(f"/api/availability?{query}", **self.headers)
            self.assertEqual(res.status_code, 400, f"Expected 400 for {query}")

    def test_smallest_suitable_table_allocation_and_conflict(self):
        # 1) Party of 8 takes Table 6 (only table >= 8)
        res8 = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 8,
                "name": "Priya Nair",
                "email": "priya@example.com",
                "notes": "Corner table please",
            }
        )
        self.assertEqual(res8.status_code, 201)
        data8 = res8.json()
        self.assertEqual(data8["table_number"], 6)
        uuid.UUID(data8["reference"])

        # Another party of 7 at 19:00 must receive 409 Conflict
        res7_conflict = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 7,
                "name": "Vikram Rao",
                "email": "vikram@example.com",
                "notes": "",
            }
        )
        self.assertEqual(res7_conflict.status_code, 409)

        # Availability for 7 guests should no longer list 19:00
        avail7 = self.client.get(
            f"/api/availability?date={self.future_date}&guests=7",
            **self.headers,
        )
        self.assertNotIn("19:00", [s["time"] for s in avail7.json()["slots"]])

        # Party of 2 at 19:00 still gets Table 1, then Table 2, then Table 3
        res2_a = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 2,
                "name": "Guest One",
                "email": "g1@example.com",
            }
        )
        res2_b = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 2,
                "name": "Guest Two",
                "email": "g2@example.com",
            }
        )
        res2_c = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 2,
                "name": "Guest Three",
                "email": "g3@example.com",
            }
        )
        self.assertEqual(res2_a.json()["table_number"], 1)
        self.assertEqual(res2_b.json()["table_number"], 2)
        self.assertEqual(res2_c.json()["table_number"], 3)

    def test_invalid_customer_details_return_400(self):
        res = self._post_reservation(
            {
                "date": self.future_date,
                "time": "19:00",
                "guests": 2,
                "name": "   ",
                "email": "not-an-email",
                "notes": "x" * 501,
            }
        )
        self.assertEqual(res.status_code, 400)
        errors = res.json()["errors"]
        self.assertIn("name", errors)
        self.assertIn("email", errors)
        self.assertIn("notes", errors)

    def test_database_unique_constraint_prevents_double_booking(self):
        booking_date = get_current_ist().date() + timedelta(days=5)
        Reservation.objects.create(
            date=booking_date,
            time=time(19, 0),
            table_number=1,
            guests=2,
            name="First Guest",
            email="first@example.com",
        )
        with self.assertRaises(IntegrityError):
            Reservation.objects.create(
                date=booking_date,
                time=time(19, 0),
                table_number=1,
                guests=2,
                name="Duplicate Guest",
                email="dup@example.com",
            )


@override_settings(BOOKING_API_KEY=TEST_API_KEY)
class ConcurrentReservationTests(TransactionTestCase):
    """Verifies simultaneous booking attempts allocate distinct tables and reject overflow."""

    def test_simultaneous_bookings_for_party_of_six_only_allow_two(self):
        # For 6 guests, only Table 5 (cap 6) and Table 6 (cap 8) are suitable.
        if connection.vendor == "sqlite":
            self.skipTest("Concurrent write threads require MySQL InnoDB.")

        future_date = (get_current_ist().date() + timedelta(days=4)).isoformat()

        def attempt_booking(idx: int):
            connection.close()
            client = Client()
            response = client.post(
                "/api/reservations",
                data=json.dumps(
                    {
                        "date": future_date,
                        "time": "20:30",
                        "guests": 6,
                        "name": f"Concurrent Guest {idx}",
                        "email": f"guest{idx}@example.com",
                        "notes": "",
                    }
                ),
                content_type="application/json",
                HTTP_X_BOOKING_KEY=TEST_API_KEY,
            )
            connection.close()
            return response.status_code, response.json()

        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(attempt_booking, range(5)))

        statuses = [status for status, _body in results]
        self.assertEqual(statuses.count(201), 2)
        self.assertEqual(statuses.count(409), 3)

        tables = sorted(body["table_number"] for status, body in results if status == 201)
        self.assertEqual(tables, [5, 6])


class AdminIntegrationTests(TestCase):
    """Verifies staff access to reservations in Django admin."""

    def setUp(self):
        User = get_user_model()
        self.admin_user = User.objects.create_superuser(
            username="manager",
            email="manager@saffronandsage.in",
            password="StrongAdminPassword123!",
        )
        self.client.force_login(self.admin_user)
        self.reservation = Reservation.objects.create(
            date=get_current_ist().date() + timedelta(days=2),
            time=time(19, 0),
            table_number=3,
            guests=4,
            name="Ananya Sharma",
            email="ananya@example.com",
            notes="Anniversary dinner",
        )

    def test_admin_changelist_search_and_delete(self):
        changelist_url = reverse("admin:bookings_reservation_changelist")
        res = self.client.get(changelist_url)
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, "Ananya Sharma")
        self.assertContains(res, str(self.reservation.reference))

        search_res = self.client.get(f"{changelist_url}?q=ananya@example.com")
        self.assertEqual(search_res.status_code, 200)
        self.assertContains(search_res, "Ananya Sharma")

        delete_url = reverse("admin:bookings_reservation_delete", args=[self.reservation.pk])
        del_res = self.client.post(delete_url, {"post": "yes"})
        self.assertEqual(del_res.status_code, 302)
        self.assertFalse(Reservation.objects.filter(pk=self.reservation.pk).exists())
