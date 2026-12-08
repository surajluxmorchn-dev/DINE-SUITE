
from django.contrib import admin
from django.urls import include, path
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path("admin/", admin.site.urls),

    # Authentication and Users APIs
    path("api/", include("accounts.urls")),

    # Restaurant APIs
    path("api/", include("restaurant.urls")),

    # Inventory, Staff and Reports APIs
    path("api/", include("inventory.urls")),
    path("api/", include("staffing.urls")),
    path("api/", include("reports.urls")),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
