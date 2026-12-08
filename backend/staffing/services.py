from datetime import timedelta

from django.utils import timezone

from .models import Attendance

AUTO_CLOCK_OUT_AFTER = timedelta(hours=12)


def auto_clock_out_expired(now=None):
    """Persist checkout at 12 hours for attendance sessions left open."""
    now = now or timezone.now()
    expired = Attendance.objects.filter(
        clock_out__isnull=True,
        clock_in__lte=now - AUTO_CLOCK_OUT_AFTER,
    ).only("id", "clock_in")
    for attendance in expired.iterator():
        Attendance.objects.filter(
            pk=attendance.pk,
            clock_out__isnull=True,
        ).update(clock_out=attendance.clock_in + AUTO_CLOCK_OUT_AFTER)
