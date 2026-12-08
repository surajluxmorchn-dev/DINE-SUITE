from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import User
from .permissions import CAN_CREATE
from .validation import (
    validate_email,
    validate_first_name,
    validate_password,
    validate_phone,
    validate_username,
)


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "first_name", "email", "phone", "role", "is_active"]
        read_only_fields = fields


class LoginSerializer(TokenObtainPairSerializer):
    default_error_messages = {"no_active_account": "Invalid username or password"}

    def validate(self, attrs):
        username = attrs.get("username", "").strip()
        if not username:
            raise serializers.ValidationError({"username": "Username is required."})
        attrs["username"] = username
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        data["redirect"] = f"/{self.user.role}"
        return data


class AccountSerializer(serializers.Serializer):
    first_name = serializers.CharField(required=True, allow_blank=False, max_length=50)
    username = serializers.CharField(required=True, allow_blank=False, max_length=30)
    email = serializers.CharField(required=True, allow_blank=False, max_length=120)
    phone = serializers.CharField(required=True, allow_blank=False, max_length=20)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=64)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=64)

    def validate_first_name(self, value):
        return validate_first_name(value)

    def validate_username(self, value):
        return validate_username(value)

    def validate_email(self, value):
        return validate_email(value)

    def validate_phone(self, value):
        return validate_phone(value)

    def validate_password(self, value):
        input_data = self.initial_data
        user = User(
            username=input_data.get("username", "") if isinstance(input_data.get("username"), str) else "",
            first_name=input_data.get("first_name", "") if isinstance(input_data.get("first_name"), str) else "",
            email=input_data.get("email", "") if isinstance(input_data.get("email"), str) else "",
        )
        return validate_password(value, user=user)

    def validate(self, attrs):
        if attrs["password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        return attrs


class CreateUserSerializer(AccountSerializer, serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id", "username", "first_name", "email", "phone", "password",
            "confirm_password", "role",
        ]

    def validate_role(self, value):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError("Authentication is required.")
        allowed_roles = [
            role for role in CAN_CREATE.get(request.user.role, [])
            if role != "admin"
        ]
        if request.user.role == "owner":
            allowed_roles = [*allowed_roles, "owner"]
        if value not in allowed_roles:
            raise serializers.ValidationError("You cannot create this role.")
        return value

    def create(self, validated_data):
        validated_data.pop("confirm_password")
        return User.objects.create_user(**validated_data)


class OwnerRegisterSerializer(AccountSerializer):
    def create(self, validated_data):
        validated_data.pop("confirm_password")
        return User.objects.create_user(role="owner", is_active=True, **validated_data)


class RegisterSerializer(OwnerRegisterSerializer):
    pass
