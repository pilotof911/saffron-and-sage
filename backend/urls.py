"""URL configuration for Saffron & Sage backend."""
from django.contrib import admin
from django.urls import include, path

admin.site.site_header = "Saffron & Sage — Staff Administration"
admin.site.site_title = "Saffron & Sage Admin"
admin.site.index_title = "Restaurant Reservations"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", include("bookings.urls")),
]
