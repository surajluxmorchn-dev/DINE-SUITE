from django.urls import path

from . import views

urlpatterns = [
    path("reports/summary/", views.SummaryView.as_view()),
    path("reports/dashboard/", views.DashboardView.as_view()),
    path("reports/export/", views.ExportView.as_view()),
]
