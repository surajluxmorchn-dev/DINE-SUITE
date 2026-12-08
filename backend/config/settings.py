
import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv


# --------------------------------------------------
# BASE DIRECTORY
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from backend/.env
load_dotenv(BASE_DIR / ".env")


# --------------------------------------------------
# SECURITY SETTINGS
# --------------------------------------------------

# Never crash on missing env vars — fall back safely.
# Production la DJANGO_SECRET_KEY set pannunga (deploy platform env var).
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or "dev-only-change-me-in-production-please-set-a-real-key"

# Safe default: DEBUG off unless explicitly enabled (DEBUG=1).
DEBUG = os.environ.get("DEBUG", "0").strip() in ("1", "true", "True", "yes", "YES")

# Wide default so a missing/unreachable host never blocks startup.
ALLOWED_HOSTS = ["*"] if not os.environ.get("ALLOWED_HOSTS") else [
    h.strip() for h in os.environ.get("ALLOWED_HOSTS").split(",") if h.strip()
]

# SECURE_SSL_REDIRECT and friends — safe defaults so no deploy surprises.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = False  # platform handles HTTPS; set True if behind your own LB
CSRF_TRUSTED_ORIGINS = [
    o for o in os.environ.get("CSRF_TRUSTED_ORIGINS", "").split(",") if o
]


# --------------------------------------------------
# INSTALLED APPS
# --------------------------------------------------

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",

    # Third-party apps
    "rest_framework",
    "corsheaders",

    # Local apps
    "accounts",
    "restaurant",
    "inventory",
    "staffing",
    "reports",
]

# WhiteNoise optional — installed ah irundha dhaan add panrom.
try:
    import whitenoise  # noqa: F401
    INSTALLED_APPS.append("whitenoise.runserver_nostatic")
except ImportError:
    pass


# --------------------------------------------------
# MIDDLEWARE
# --------------------------------------------------

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",

    "django.middleware.security.SecurityMiddleware",

    "django.contrib.sessions.middleware.SessionMiddleware",

    "django.middleware.common.CommonMiddleware",

    "django.middleware.csrf.CsrfViewMiddleware",

    "django.contrib.auth.middleware.AuthenticationMiddleware",

    "django.contrib.messages.middleware.MessageMiddleware",

    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# WhiteNoise middleware — SecurityMiddleware ku appuram insert pannanum.
try:
    import whitenoise  # noqa: F401
    MIDDLEWARE.insert(
        MIDDLEWARE.index("django.middleware.security.SecurityMiddleware") + 1,
        "whitenoise.middleware.WhiteNoiseMiddleware",
    )
    STORAGES = {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
    }
except ImportError:
    STORAGES = {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }


# --------------------------------------------------
# URL CONFIGURATION
# --------------------------------------------------

ROOT_URLCONF = "config.urls"


# --------------------------------------------------
# TEMPLATES
# --------------------------------------------------

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",

        "DIRS": [],

        "APP_DIRS": True,

        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",

                "django.contrib.auth.context_processors.auth",

                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]


# --------------------------------------------------
# DATABASE CONFIGURATION - MySQL via PyMySQL
# --------------------------------------------------

# PyMySQL shim — import pannum pothu error varakoodathu.
try:
    import pymysql
    pymysql.install_as_MySQLdb()
except ImportError:
    pass

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.mysql",
        "NAME": os.environ.get("DB_NAME") or "restaurant_db",
        "USER": os.environ.get("DB_USER") or "root",
        "PASSWORD": os.environ.get("DB_PASSWORD") or "",
        "HOST": os.environ.get("DB_HOST") or "127.0.0.1",
        "PORT": os.environ.get("DB_PORT") or "3306",
        "OPTIONS": {
            "charset": "utf8mb4",
            "connect_timeout": 10,
        },
        "CONN_MAX_AGE": 60,
        "ATOMIC_REQUESTS": False,
    }
}

# Friendly startup hint when the database is missing or the password is wrong.
if not os.path.exists(BASE_DIR / '.env') and not os.environ.get('DB_NAME'):
    print("\n[backend/.env not found] Copy the template first:")
    print("   Copy-Item backend/.env.example backend/.env   (Windows)")
    print("   cp backend/.env.example backend/.env          (Mac/Linux)")
    print("then edit the values and run:  python setup_db.py\n")


# --------------------------------------------------
# CUSTOM USER MODEL
# --------------------------------------------------

AUTH_USER_MODEL = "accounts.User"


# --------------------------------------------------
# PASSWORD VALIDATION
# --------------------------------------------------

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "UserAttributeSimilarityValidator"
        ),
    },

    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "MinimumLengthValidator"
        ),

        "OPTIONS": {
            "min_length": 8,
        },
    },

    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "CommonPasswordValidator"
        ),
    },

    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "NumericPasswordValidator"
        ),
    },
]


# --------------------------------------------------
# DJANGO REST FRAMEWORK
# --------------------------------------------------

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],

    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],

    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],

    # ScopedRateThrottle views la use pannurathu, so rates kandippa venum.
    # Env var override support — production la thagundha maari maathalam.
    "DEFAULT_THROTTLE_RATES": {
        "login": os.environ.get("THROTTLE_LOGIN", "10/min"),
        "authorize": os.environ.get("THROTTLE_AUTHORIZE", "10/min"),
        "register": os.environ.get("THROTTLE_REGISTER", "5/min"),
    },
}


# --------------------------------------------------
# JWT CONFIGURATION
# --------------------------------------------------

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=8),

    "AUTH_HEADER_TYPES": ("Bearer",),
}


# --------------------------------------------------
# CORS CONFIGURATION
# --------------------------------------------------

CORS_ALLOWED_ORIGINS = [
    o.strip() for o in os.environ.get(
        "FRONTEND_ORIGIN",
        "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:3000",
    ).split(",") if o.strip()
]

# Same protocol bug fix: https origins ah allow panna, deploy la CORS error varakoodathu.
CORS_ALLOW_ALL_ORIGINS = os.environ.get("CORS_ALLOW_ALL", "0") == "1"  # emergency fallback
CORS_ALLOW_CREDENTIALS = True


# --------------------------------------------------
# LANGUAGE AND TIMEZONE
# --------------------------------------------------

LANGUAGE_CODE = "en-us"

TIME_ZONE = "Asia/Kolkata"

USE_TZ = True


# --------------------------------------------------
# STATIC FILES
# --------------------------------------------------

STATIC_URL = "static/"
# collectstatic output — deploy la kandippa venum, illa error varum.
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
DATA_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024

# WhiteNoise — static files ah serve panna, deploy la 500 error varakoodathu.
# (whitenoise illa na skip; middleware la try/except la add panrom.)


# --------------------------------------------------
# DEFAULT PRIMARY KEY
# --------------------------------------------------

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# --------------------------------------------------
# RESTAURANT BILLING
# --------------------------------------------------
SERVICE_CHARGE_PCT = float(os.environ.get("SERVICE_CHARGE_PCT", "5"))
TAX_PCT = float(os.environ.get("TAX_PCT", "5"))
TABLE_COUNT = int(os.environ.get("TABLE_COUNT", "10"))
