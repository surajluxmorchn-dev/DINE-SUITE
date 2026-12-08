"""One-time database setup — run this on any new laptop:

    cd backend
    python setup_db.py

Reads backend/.env, connects to MySQL as admin (root), creates the
database and user if they do not exist, then runs migrations.

It works with ANY password/DB name/user you put in .env.
If your own MySQL root password differs from DB_PASSWORD, set it via
the ADMIN_DB_PASSWORD env var or answer the prompt.
"""
import getpass
import os
import sys

from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

DB_NAME = os.environ.get("DB_NAME") or "restaurant_db"
DB_USER = os.environ.get("DB_USER") or "root"
DB_PASSWORD = os.environ.get("DB_PASSWORD") or ""
DB_HOST = os.environ.get("DB_HOST") or "127.0.0.1"
DB_PORT = os.environ.get("DB_PORT") or "3306"

try:
    import pymysql

    pymysql.install_as_MySQLdb()
except ImportError:
    import MySQLdb  # noqa: F401


def admin_connect():
    """Connect as an admin (root) so we can create the database/user."""
    candidates = []
    if os.environ.get("ADMIN_DB_PASSWORD"):
        candidates.append(os.environ["ADMIN_DB_PASSWORD"])
    candidates.append(DB_PASSWORD)
    answer = getpass.getpass(
        f"MySQL admin (root) password on {DB_HOST} [blank = use .env password]: "
    )
    if answer:
        candidates.insert(0, answer)
    last_error = None
    for pwd in candidates:
        try:
            conn = pymysql.connect(
                host=DB_HOST, port=int(DB_PORT), user="root", password=pwd,
                connect_timeout=5,
            )
            return conn, pwd
        except Exception as exc:  # noqa: BLE001
            last_error = exc
    print(f"Could not connect to MySQL as root on {DB_HOST}:{DB_PORT}")
    print(last_error)
    sys.exit(1)


def main():
    conn, _admin_pwd = admin_connect()
    cur = conn.cursor()
    print(f"Creating database {DB_NAME!r} if missing...")
    cur.execute(
        f"CREATE DATABASE IF NOT EXISTS `{DB_NAME}` "
        "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
    )
    # Make sure the app user can use it (root already can; harmless otherwise).
    try:
        print(f"Granting {DB_USER!r} access...")
        cur.execute(
            f"CREATE USER IF NOT EXISTS %s@'%%' IDENTIFIED BY %s", (DB_USER, DB_PASSWORD)
        )
        cur.execute(
            f"ALTER USER %s@'%%' IDENTIFIED BY %s", (DB_USER, DB_PASSWORD)
        )
        cur.execute(
            f"GRANT ALL PRIVILEGES ON `{DB_NAME}`.* TO %s@'%%'", (DB_USER,)
        )
        cur.execute("FLUSH PRIVILEGES")
    except Exception as exc:  # noqa: BLE001
        print(f"Note: could not create/grant user {DB_USER!r} ({exc}).")
        print("If you are using root, this is fine — continuing.")
    conn.commit()
    conn.close()
    print("Database ready. Running migrations...")
    os.chdir(BASE_DIR)
    from django.core.management import call_command

    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import django

    django.setup()
    call_command("migrate", interactive=False)
    print("\nDone! Now run:  python manage.py runserver")


if __name__ == "__main__":
    main()
