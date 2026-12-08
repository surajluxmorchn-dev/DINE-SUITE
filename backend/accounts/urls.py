
from django.urls import path

from .views import (
    LoginView,
    MeView,
    DashboardView,
    UsersView,
    UserDetailView,
    UserPasswordResetView,
    SetupStatusView,
    RegisterOwnerView,
)


urlpatterns = [

    # Login
    path(
        "auth/login/",
        LoginView.as_view(),
        name="login",
    ),

    # Current user
    path(
        "auth/me/",
        MeView.as_view(),
        name="me",
    ),

    # Role dashboard
    path(
        "dashboard/<str:role>/",
        DashboardView.as_view(),
        name="dashboard",
    ),

    # Owner-only signup
    path("auth/register/", RegisterOwnerView.as_view(), name="register"),
    path("auth/setup/", SetupStatusView.as_view(), name="setup-status"),
    path("auth/register-owner/", RegisterOwnerView.as_view(), name="register-owner"),

    # Users
    path(
        "users/",
        UsersView.as_view(),
        name="users",
    ),
    path("users/<int:pk>/", UserDetailView.as_view(), name="user-detail"),
    path("users/<int:pk>/password/", UserPasswordResetView.as_view(), name="user-password-reset"),

]
