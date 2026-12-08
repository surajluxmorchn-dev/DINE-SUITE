import re

from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import EmailValidator
from rest_framework.serializers import ValidationError

from .models import User

USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,30}$")
PASSWORD_RE = re.compile(r"(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}")


def validate_first_name(value):
    value = value.strip().replace("<", "").replace(">", "")
    if len(value) < 2:
        raise ValidationError("Name must contain at least 2 characters.")
    if len(value) > 50:
        raise ValidationError("Name cannot exceed 50 characters.")
    return value


def validate_username(value):
    value = re.sub(r"\s+", "", value)
    if not USERNAME_RE.fullmatch(value):
        raise ValidationError(
            "Username must be 3-30 characters and contain only letters, numbers, dots, underscores, and hyphens."
        )
    if User.objects.filter(username__iexact=value).exists():
        raise ValidationError("Username already exists.")
    return value


def validate_email(value):
    value = value.strip().lower()
    try:
        EmailValidator()(value)
    except DjangoValidationError:
        raise ValidationError("Enter an email address in a valid format.")
    if User.objects.filter(email__iexact=value).exists():
        raise ValidationError("Email already registered.")
    return value


def validate_phone(value):
    value = value.strip()
    if not re.fullmatch(r"\+?[0-9\s()-]+", value):
        raise ValidationError("Phone number must contain 10 valid digits.")
    digits = re.sub(r"\D", "", value)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) > 10:
        raise ValidationError("Phone number cannot exceed 10 digits.")
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise ValidationError("Enter a valid 10-digit Indian mobile number starting with 6-9.")
    return f"+91{digits}"


def validate_password(value, user=None):
    if not PASSWORD_RE.fullmatch(value):
        raise ValidationError(
            "Password must be 8-64 characters with at least one uppercase letter, lowercase letter, number, and special character."
        )
    try:
        password_validation.validate_password(value, user=user)
    except DjangoValidationError as error:
        raise ValidationError(list(error.messages))
    return value
