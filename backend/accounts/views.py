
from django.contrib.auth import get_user_model

from rest_framework import generics, status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from rest_framework_simplejwt.views import TokenObtainPairView

from .permissions import CAN_CREATE, role_required
from .validation import validate_password

from .serializers import (
    CreateUserSerializer,
    LoginSerializer,
    UserSerializer,
)


User = get_user_model()


# ========================================
# ROLE MODULES
# ========================================

MODULES = {
    "owner": "Reports, revenue, branches, staff control",
    "manager": "Shift schedule, inventory, staff management",
    "admin": "Tasks, attendance, shift details",
    "waiter": "Tables, take orders, serve orders",
    "kitchen": "Incoming orders, prep status, stock alerts",
    "cashier": "Billing, payments, daily cash summary",
}


# ========================================
# LOGIN API
# POST /api/auth/login/
# ========================================

class LoginView(TokenObtainPairView):

    serializer_class = LoginSerializer

    permission_classes = []
    authentication_classes = []

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


# ========================================
# CURRENT USER API
# GET /api/auth/me/
# ========================================

class MeView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        return Response({
            "user": UserSerializer(request.user).data
        })


# ========================================
# ROLE DASHBOARD API
# GET /api/dashboard/<role>/
# ========================================

class DashboardView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request, role):

        if role not in MODULES:
            raise NotFound("Unknown role.")

        if request.user.role != role:
            raise PermissionDenied(
                "You do not have access to this page."
            )

        return Response({
            "role": role,
            "message": (
                f"Welcome "
                f"{request.user.first_name or request.user.username}"
            ),
            "modules": MODULES[role],
        })


# ========================================
# USERS API
# GET  /api/users/
# POST /api/users/
# ========================================

class UsersView(generics.ListCreateAPIView):

    permission_classes = [
        role_required("owner", "manager")
    ]

    pagination_class = None

    def get_serializer_class(self):

        if self.request.method == "POST":
            return CreateUserSerializer

        return UserSerializer

    def get_queryset(self):
        allowed_roles = CAN_CREATE.get(
            self.request.user.role,
            []
        )
        if self.request.user.role == "owner":
            allowed_roles = [*allowed_roles, "owner"]

        return User.objects.filter(
            role__in=allowed_roles
        ).exclude(pk=self.request.user.pk).order_by("id")


# ========================================
# FIRST-TIME SETUP: create the owner from the login page
# GET  /api/auth/setup/           -> {"ownerExists": bool}
# POST /api/auth/register-owner/  -> only works while NO owner exists
# ========================================

class SetupStatusView(APIView):
    permission_classes = []
    authentication_classes = []

    def get(self, request):
        return Response({"ownerExists": User.objects.filter(role="owner").exists()})


class RegisterOwnerView(APIView):
    permission_classes = []
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    def post(self, request):
        from django.db import transaction
        from .serializers import OwnerRegisterSerializer

        serializer = OwnerRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            if User.objects.select_for_update().filter(role="owner").exists():
                return Response({"detail": "An owner account already exists. Ask the owner to create your account."},
                                status=status.HTTP_403_FORBIDDEN)
            serializer.save()
        return Response({"detail": "Owner account created. You can log in now."}, status=status.HTTP_201_CREATED)


# ========================================
# ACTIVATE / DEACTIVATE A USER
# PATCH /api/users/<id>/   {"is_active": true|false}
# Owner and manager can only change the roles they manage, never themselves.
# ========================================

class UserDetailView(APIView):

    permission_classes = [role_required("owner", "manager")]

    def patch(self, request, pk):
        user = User.objects.filter(
            pk=pk,
            role__in=CAN_CREATE.get(request.user.role, []),
        ).first()

        if not user or user.pk == request.user.pk:
            raise NotFound("User not found")

        if not isinstance(request.data.get("is_active"), bool):
            raise ValidationError({"is_active": "true or false is required"})

        user.is_active = request.data["is_active"]
        user.save(update_fields=["is_active"])

        return Response(UserSerializer(user).data)


class UserPasswordResetView(APIView):
    permission_classes = [role_required("owner", "manager")]

    def post(self, request, pk):
        user = User.objects.filter(pk=pk, role__in=CAN_CREATE.get(request.user.role, [])).first()
        if not user:
            raise NotFound("User not found")
        password = request.data.get("password", "")
        if not isinstance(password, str):
            raise ValidationError({"password": "Password is required."})
        validate_password(password, user=user)
        user.set_password(password)
        user.save(update_fields=["password"])
        return Response({"detail": "Password reset successfully"})
