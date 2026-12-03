from django.urls import re_path

from . import views

urlpatterns = [
    re_path(r"^health/?$", views.health_check, name="health_check"),
    re_path(r"^api/availability/?$", views.availability_view, name="availability"),
    re_path(r"^api/reservations/?$", views.reservations_view, name="reservations"),
]
