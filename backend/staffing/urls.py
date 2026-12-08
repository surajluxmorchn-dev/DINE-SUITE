# backend/staffing/urls.py

from django.urls import path

from . import complaint_views, views

urlpatterns = [
    path("complaints/", complaint_views.ComplaintsView.as_view()),
    path(
        "complaints/<int:pk>/",
        complaint_views.ComplaintDetailView.as_view(),
    ),
    path("staff/me/", views.MeView.as_view()),
    path("staff/today/", views.TodayView.as_view()),
    path("staff/tasks/", views.TasksView.as_view()),
    path("staff/tasks/<int:pk>/", views.TaskDetailView.as_view()),
    path("staff/task-templates/", views.TemplatesView.as_view()),
    path("staff/shifts/", views.ShiftsView.as_view()),
    path("staff/shifts/<int:pk>/", views.ShiftDetailView.as_view()),
    path("staff/shift-dashboard/", views.ShiftDashboardView.as_view()),
    path("staff/clock-in/", views.ClockInView.as_view()),
    path("staff/clock-out/", views.ClockOutView.as_view()),
    path("staff/attendance/", views.AttendanceView.as_view()),
    path("staff/attendance/summary/", views.MonthlyAttendanceView.as_view()),
    path("staff/leave-requests/", views.LeaveRequestsView.as_view()),
    path("staff/leave-requests/<int:pk>/", views.LeaveRequestDetailView.as_view()),
]