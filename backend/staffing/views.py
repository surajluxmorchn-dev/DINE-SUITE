# backend/staffing/views.py
"""Staff: daily tasks, shift schedule, clock in / out and today's team status."""
from datetime import date as Date, datetime, timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import CAN_CREATE, role_required
from restaurant.services import notify
from restaurant.views import clean_text, ms

from .models import Attendance, LeaveRequest, Shift, Task, TaskTemplate
from .services import auto_clock_out_expired

User = get_user_model()
ADMINS = ("manager", "owner")
SHIFTABLE_ROLES = tuple(role for role, _ in User.Role.choices if role != "owner")
WORKERS = ("admin", "waiter", "kitchen", "cashier", "manager", "owner")  # everyone who clocks in
GRACE_MINUTES = 10
PRIORITIES = ("low", "normal", "high")
WEEKENDS = (5, 6)  # Saturday, Sunday (Python weekday: Monday = 0)
SHIFT_MAX_HOURS = 16
# Public holidays, "YYYY-MM-DD": "Name"
HOLIDAYS = {
    "2026-01-01": "New Year",
    "2026-01-26": "Republic Day",
    "2026-03-04": "Holi",
    "2026-05-01": "May Day",
    "2026-08-15": "Independence Day",
    "2026-10-02": "Gandhi Jayanti",
    "2026-11-08": "Diwali",
    "2026-12-25": "Christmas",
}


# ---------------------------------------------------------------- helpers
def day(v, field="date", default=None):
    if v in (None, ""):
        return default or timezone.localdate()
    try:
        return Date.fromisoformat(str(v))
    except ValueError:
        raise ValidationError({field: "Use a date like 2026-11-11"})


def clock(v, field):
    try:
        return datetime.strptime(str(v), "%H:%M").time()
    except ValueError:
        raise ValidationError({field: "Use a time like 09:30"})


def shift_datetimes(d, start, end):
    """Naive local start/end. A shift whose end is at or before its start runs into the next day."""
    overnight = end <= start
    start_dt = datetime.combine(d, start)
    end_dt = datetime.combine(d + timedelta(days=1) if overnight else d, end)
    return start_dt, end_dt


def shift_bounds(shift):
    return shift_datetimes(shift.date, shift.start, shift.end)


def aware(dt):
    return timezone.make_aware(dt, timezone.get_current_timezone())


def manageable(actor, user_id, field="assigneeId"):
    try:
        u = User.objects.get(pk=int(user_id), is_active=True, role__in=list(CAN_CREATE[actor.role]) + ([actor.role] if actor.role == "manager" else []))
    except (User.DoesNotExist, TypeError, ValueError):
        raise ValidationError({field: "Choose a person from your team"})
    return u


def name_of(u):
    return u.first_name or u.username


def task_json(t):
    return {"id": t.id, "title": t.title, "notes": t.notes, "assigneeId": t.assignee_id, "assignee": name_of(t.assignee),
            "role": t.assignee.role, "by": name_of(t.assigned_by) if t.assigned_by else "Daily checklist",
            "date": t.date.isoformat(), "priority": t.priority, "done": t.done, "doneAt": ms(t.done_at), "daily": t.template_id is not None}


def shift_json(s):
    overnight = s.end <= s.start
    return {"id": s.id, "userId": s.user_id, "user": name_of(s.user), "role": s.user.role, "date": s.date.isoformat(),
            "start": s.start.strftime("%H:%M"), "end": s.end.strftime("%H:%M"), "note": s.note,
            "overnight": overnight,
            "endDate": (s.date + timedelta(days=1)).isoformat() if overnight else s.date.isoformat()}


def att_json(a):
    end = a.clock_out or timezone.now()
    return {"id": a.id, "userId": a.user_id, "user": name_of(a.user), "role": a.user.role, "date": a.date.isoformat(),
            "in": ms(a.clock_in), "out": ms(a.clock_out), "late": a.late_minutes, "open": a.clock_out is None,
            "hours": round((end - a.clock_in).total_seconds() / 3600, 2)}


def leave_json(leave):
    return {
        "id": leave.pk,
        "userId": leave.user_id,
        "user": name_of(leave.user),
        "role": leave.user.role,
        "startDate": leave.start_date.isoformat(),
        "endDate": leave.end_date.isoformat(),
        "reason": leave.reason,
        "status": leave.status,
        "reviewNote": leave.review_note,
        "createdAt": ms(leave.created_at),
        "reviewedAt": ms(leave.reviewed_at),
        "reviewedBy": name_of(leave.reviewed_by) if leave.reviewed_by else "",
    }


def ensure_daily(d):
    """Create today's checklist tasks from the active templates (once per person per day)."""
    staff = list(User.objects.filter(role="admin", is_active=True))
    for tpl in TaskTemplate.objects.filter(active=True).select_related("assignee"):
        people = [tpl.assignee] if tpl.assignee and tpl.assignee.is_active else ([] if tpl.assignee else staff)
        for u in people:
            Task.objects.get_or_create(template=tpl, assignee=u, date=d, defaults=dict(
                title=tpl.title, notes=tpl.notes, priority=tpl.priority))


# ---------------------------------------------------------------- tasks
class TasksView(APIView):
    permission_classes = [role_required(*WORKERS, "owner")]

    def get(self, request):
        d = day(request.query_params.get("date"))
        if d == timezone.localdate():
            ensure_daily(d)
        qs = Task.objects.filter(date=d).select_related("assignee", "assigned_by")
        if request.user.role not in ADMINS:
            qs = qs.filter(assignee=request.user)
        elif request.query_params.get("assignee", "").isdigit():
            qs = qs.filter(assignee_id=int(request.query_params["assignee"]))
        return Response([task_json(t) for t in qs])

    def post(self, request):
        if request.user.role not in ADMINS:
            raise PermissionDenied("Only a manager or owner can assign tasks")
        title = clean_text(request.data.get("title"), 120)
        if len(title) < 3:
            raise ValidationError({"title": "Task title must be at least 3 characters"})
        pr = request.data.get("priority", "normal")
        if pr not in PRIORITIES:
            raise ValidationError({"priority": "Choose low, normal or high"})
        d = day(request.data.get("date"))
        if d < timezone.localdate():
            raise ValidationError({"date": "Pick today or a later date"})
        who = manageable(request.user, request.data.get("assigneeId"))
        t = Task.objects.create(title=title, notes=clean_text(request.data.get("notes"), 200), assignee=who,
                                assigned_by=request.user, date=d, priority=pr)
        notify("task", f"New task: {title}", user=who)
        return Response(task_json(t), status=201)


class TaskDetailView(APIView):
    permission_classes = [role_required(*WORKERS, "owner")]

    @transaction.atomic
    def patch(self, request, pk):
        try:
            t = Task.objects.select_for_update().select_related("assignee", "assigned_by").get(pk=pk)
        except Task.DoesNotExist:
            raise ValidationError({"detail": "Task not found"})
        is_admin = request.user.role in ADMINS
        if not is_admin and t.assignee_id != request.user.pk:
            raise PermissionDenied("This is not your task")
        if "done" in request.data:
            t.done = bool(request.data["done"])
            t.done_at = timezone.now() if t.done else None
        if is_admin:
            if "title" in request.data:
                title = clean_text(request.data["title"], 120)
                if len(title) < 3:
                    raise ValidationError({"title": "Task title must be at least 3 characters"})
                t.title = title
            if "priority" in request.data:
                if request.data["priority"] not in PRIORITIES:
                    raise ValidationError({"priority": "Choose low, normal or high"})
                t.priority = request.data["priority"]
            if "notes" in request.data:
                t.notes = clean_text(request.data["notes"], 200)
        t.save()
        return Response(task_json(t))

    def delete(self, request, pk):
        if request.user.role not in ADMINS:
            raise PermissionDenied("Only a manager or owner can delete tasks")
        Task.objects.filter(pk=pk).delete()
        return Response(status=204)


class TemplatesView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        return Response([{"id": t.id, "title": t.title, "notes": t.notes, "priority": t.priority,
                          "assigneeId": t.assignee_id, "assignee": name_of(t.assignee) if t.assignee else "All staff"}
                         for t in TaskTemplate.objects.filter(active=True).select_related("assignee")])

    def post(self, request):
        title = clean_text(request.data.get("title"), 120)
        if len(title) < 3:
            raise ValidationError({"title": "Task title must be at least 3 characters"})
        who = manageable(request.user, request.data["assigneeId"]) if request.data.get("assigneeId") else None
        t = TaskTemplate.objects.create(title=title, notes=clean_text(request.data.get("notes"), 200), assignee=who,
                                        priority=request.data.get("priority") if request.data.get("priority") in PRIORITIES else "normal")
        return Response({"id": t.id}, status=201)

    def delete(self, request):
        TaskTemplate.objects.filter(pk=request.query_params.get("id") or 0).update(active=False)
        return Response(status=204)


# ---------------------------------------------------------------- shifts
class ShiftsView(APIView):
    permission_classes = [role_required(*WORKERS, "owner")]

    def get(self, request):
        auto_clock_out_expired()
        today = timezone.localdate()
        start = day(request.query_params.get("from"), "from", today - timedelta(days=today.weekday()))
        end = day(request.query_params.get("to"), "to", start + timedelta(days=6))
        if (end - start).days > 62:
            raise ValidationError({"to": "Choose a range of up to 62 days"})
        qs = Shift.objects.filter(
            date__range=(start, end),
            user__role__in=SHIFTABLE_ROLES,
        ).select_related("user")
        if request.user.role not in ADMINS:
            qs = qs.filter(user=request.user)
        return Response([shift_json(s) for s in qs])

    @transaction.atomic
    def post(self, request):
        if request.user.role not in ADMINS:
            raise PermissionDenied("Only a manager or owner can plan shifts")
        who = manageable(request.user, request.data.get("userId"), "userId")
        if who.role == "manager" and request.user.role != "owner":
            raise PermissionDenied("Only the owner can schedule manager shifts")
        d = day(request.data.get("date"))
        if d < timezone.localdate():
            raise ValidationError({"date": "Pick today or a later date"})
        s, e = clock(request.data.get("start"), "start"), clock(request.data.get("end"), "end")
        if s == e:
            raise ValidationError({"end": "Start and end time cannot be the same"})
        start_dt, end_dt = shift_datetimes(d, s, e)
        if end_dt - start_dt > timedelta(hours=SHIFT_MAX_HOURS):
            raise ValidationError({"end": f"A shift can be at most {SHIFT_MAX_HOURS} hours long"})
        for other in Shift.objects.filter(user=who, date__range=(d - timedelta(days=1), d + timedelta(days=1))):
            o_start, o_end = shift_bounds(other)
            if start_dt < o_end and o_start < end_dt:
                raise ValidationError({"detail": f"{name_of(who)} already has a shift that overlaps this time"})
        sh = Shift.objects.create(user=who, date=d, start=s, end=e, note=clean_text(request.data.get("note"), 100))
        label = f"New shift {d:%a %d %b}, {s:%H:%M}-{e:%H:%M}" + (" (next day)" if e <= s else "")
        notify("shift", label, user=who)
        return Response(shift_json(sh), status=201)


class ShiftDetailView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def delete(self, request, pk):
        shift = Shift.objects.filter(
            pk=pk,
            date__gte=timezone.localdate(),
        ).select_related("user").first()
        if shift and shift.user.role == "manager" and request.user.role != "owner":
            raise PermissionDenied("Only the owner can manage manager shifts")
        if shift:
            shift.delete()
        return Response(status=204)


# ---------------------------------------------------------------- shift dashboard
SHIFT_SOON_MINUTES = 15

SHIFT_STATUS_LABEL = {
    "working": "Working now",
    "late": "Not clocked in",
    "starting": "Starts soon",
    "upcoming": "Upcoming",
    "scheduled": "Scheduled",
    "ended": "Ended",
    "completed": "Completed",
}

SHIFT_PERIOD_ORDER = ("morning", "afternoon", "evening", "night")

SHIFT_PERIOD_LABEL = {
    "morning": "Morning shift",
    "afternoon": "Afternoon shift",
    "evening": "Evening shift",
    "night": "Night shift",
}


def shift_period(start):
    h = start.hour
    if 5 <= h < 12:
        return "morning"
    if 12 <= h < 17:
        return "afternoon"
    if 17 <= h < 22:
        return "evening"
    return "night"


def period_of(shift):
    return "night" if shift.end <= shift.start else shift_period(shift.start)


def shift_status(shift, today, now_dt, att):
    start_dt, end_dt = shift_bounds(shift)
    start_dt, end_dt = aware(start_dt), aware(end_dt)

    if shift.date > today:
        return "scheduled"
    if shift.date == today:
        if att and att.clock_out is None:
            return "working"
        if att:
            return "completed"
    if now_dt > end_dt:
        return "ended" if shift.date == today else "completed"
    if now_dt >= start_dt - timedelta(minutes=SHIFT_SOON_MINUTES):
        return "starting" if now_dt < start_dt else "late"
    if shift.date < today:
        return "completed"
    return "upcoming"


class ShiftDashboardView(APIView):
    """Manager shift board: server-computed statuses, day/role filters, clock-in info and totals."""
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        today = timezone.localdate()
        start = day(request.query_params.get("from"), "from", today - timedelta(days=today.weekday()))
        end = day(request.query_params.get("to"), "to", start + timedelta(days=6))
        if end < start:
            raise ValidationError({"from": "Pick a start date on or before the end date"})
        if (end - start).days > 62:
            raise ValidationError({"to": "Choose a range of up to 62 days"})

        role = (request.query_params.get("role") or "").strip().lower()
        known_roles = SHIFTABLE_ROLES
        role_choices = [
            (value, label)
            for value, label in User.Role.choices
            if value in SHIFTABLE_ROLES
        ]
        if role in ("", "all"):
            role = ""
        elif role not in known_roles:
            raise ValidationError({"role": "Choose a valid staff role"})

        raw_date = (request.query_params.get("date") or "").strip().lower()
        picked = None
        if raw_date not in ("", "all"):
            picked = day(raw_date, "date")
            if picked < start or picked > end:
                raise ValidationError({"date": "Pick a day inside the selected range"})

        all_shifts = list(
            Shift.objects.filter(
                date__range=(start, end),
                user__role__in=SHIFTABLE_ROLES,
            )
            .select_related("user")
            .order_by("date", "start", "user__first_name", "user__username")
        )

        role_counts = {value: 0 for value in known_roles}
        for s in all_shifts:
            role_counts[s.user.role] = role_counts.get(s.user.role, 0) + 1

        role_shifts = [s for s in all_shifts if not role or s.user.role == role]

        counts_by_date = {}
        for s in role_shifts:
            counts_by_date[s.date] = counts_by_date.get(s.date, 0) + 1

        days = []
        cursor = start
        while cursor <= end:
            days.append({
                "date": cursor.isoformat(),
                "label": cursor.strftime("%a %d %b"),
                "count": counts_by_date.get(cursor, 0),
            })
            cursor += timedelta(days=1)

        shifts = [s for s in role_shifts if picked is None or s.date == picked]

        user_ids = {s.user_id for s in shifts}
        att_by_user = {}
        if user_ids:
            for a in Attendance.objects.filter(date=today, user_id__in=user_ids).order_by("user_id", "id"):
                att_by_user[a.user_id] = a

        now = timezone.now()
        now_dt = timezone.localtime(now)

        rows = []
        totals = {"total": 0, "working": 0, "late": 0, "upcoming": 0, "completed": 0, "minutes": 0}
        period_counts = {key: 0 for key in SHIFT_PERIOD_ORDER}
        staff = set()

        for s in shifts:
            att = att_by_user.get(s.user_id)
            status = shift_status(s, today, now_dt, att)
            period = period_of(s)
            shift_start, shift_end = shift_bounds(s)
            minutes = max(int((shift_end - shift_start).total_seconds() // 60), 0)

            rows.append({
                "id": s.pk,
                "userId": s.user_id,
                "user": name_of(s.user),
                "role": s.user.role,
                "date": s.date.isoformat(),
                "start": s.start.strftime("%H:%M"),
                "end": s.end.strftime("%H:%M"),
                "overnight": s.end <= s.start,
                "minutes": minutes,
                "hours": round(minutes / 60, 2),
                "note": s.note,
                "period": period,
                "periodLabel": SHIFT_PERIOD_LABEL[period],
                "status": status,
                "statusLabel": SHIFT_STATUS_LABEL[status],
                "clockedIn": bool(att and att.clock_out is None),
                "clockIn": ms(att.clock_in) if att else None,
                "clockOut": ms(att.clock_out) if att else None,
                "lateMinutes": att.late_minutes if att else 0,
            })

            totals["total"] += 1
            totals["minutes"] += minutes
            period_counts[period] += 1
            staff.add(s.user_id)
            if status == "working":
                totals["working"] += 1
            elif status == "late":
                totals["late"] += 1
            elif status in ("upcoming", "starting", "scheduled"):
                totals["upcoming"] += 1
            elif status in ("ended", "completed"):
                totals["completed"] += 1

        return Response({
            "from": start.isoformat(),
            "to": end.isoformat(),
            "today": today.isoformat(),
            "now": ms(now),
            "role": role or "all",
            "date": picked.isoformat() if picked else "all",
            "roles": [{"role": value, "label": label, "count": role_counts.get(value, 0)} for value, label in role_choices],
            "days": days,
            "periods": [
                {"period": key, "label": SHIFT_PERIOD_LABEL[key], "count": period_counts[key]}
                for key in SHIFT_PERIOD_ORDER
            ],
            "summary": {
                "total": totals["total"],
                "staff": len(staff),
                "working": totals["working"],
                "late": totals["late"],
                "upcoming": totals["upcoming"],
                "completed": totals["completed"],
                "hours": round(totals["minutes"] / 60, 1),
            },
            "shifts": rows,
        })


# ---------------------------------------------------------------- attendance
class ClockInView(APIView):
    permission_classes = [role_required(*WORKERS)]

    @transaction.atomic
    def post(self, request):
        auto_clock_out_expired()
        if Attendance.objects.filter(user=request.user, clock_out__isnull=True).exists():
            raise ValidationError({"detail": "You are already clocked in"})
        now = timezone.localtime()
        late = 0
        for sh in Shift.objects.filter(user=request.user, date__in=(now.date(), now.date() - timedelta(days=1))).order_by("-date", "start"):
            start_dt, end_dt = shift_bounds(sh)
            start_dt, end_dt = aware(start_dt), aware(end_dt)
            if start_dt - timedelta(minutes=GRACE_MINUTES) <= now <= end_dt:
                mins = int((now - start_dt).total_seconds() // 60)
                late = mins if mins > GRACE_MINUTES else 0
                break
        a = Attendance.objects.create(user=request.user, date=now.date(), clock_in=now, late_minutes=min(late, 1440))
        return Response(att_json(a), status=201)


class ClockOutView(APIView):
    permission_classes = [role_required(*WORKERS)]

    @transaction.atomic
    def post(self, request):
        auto_clock_out_expired()
        a = Attendance.objects.select_for_update().filter(user=request.user, clock_out__isnull=True).first()
        if not a:
            raise ValidationError({"detail": "You are not clocked in"})
        a.clock_out = timezone.now()
        a.save(update_fields=["clock_out"])
        return Response(att_json(a))


class MeView(APIView):
    """Return the current staff member's attendance, shift and task details."""
    permission_classes = [role_required(*WORKERS)]

    def get(self, request):
        auto_clock_out_expired()
        today = timezone.localdate()
        ensure_daily(today)
        end = day(request.query_params.get("to"), "to", today)
        start = day(request.query_params.get("from"), "from", end - timedelta(days=6))
        if end < start:
            raise ValidationError({"from": "Pick a start date on or before the end date"})
        if (end - start).days > 92:
            raise ValidationError({"to": "Choose a range of up to 92 days"})
        att = list(Attendance.objects.filter(user=request.user, date__range=(start, end)).select_related("user").order_by("-date", "-id"))
        live = Attendance.objects.filter(user=request.user, clock_out__isnull=True).select_related("user").order_by("-id").first()
        return Response({
            "today": today.isoformat(),
            "from": start.isoformat(),
            "to": end.isoformat(),
            "shifts": [shift_json(s) for s in Shift.objects.filter(user=request.user, date__range=(today, today + timedelta(days=6))).select_related("user")],
            "open": att_json(live) if live else None,
            "history": [att_json(a) for a in att],
            "tasks": [task_json(t) for t in Task.objects.filter(assignee=request.user, date=today).select_related("assignee", "assigned_by")],
        })


class AttendanceView(APIView):
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        auto_clock_out_expired()
        today = timezone.localdate()
        start = day(request.query_params.get("from"), "from", today - timedelta(days=6))
        end = day(request.query_params.get("to"), "to", today)
        if (end - start).days > 62:
            raise ValidationError({"to": "Choose a range of up to 62 days"})
        qs = Attendance.objects.filter(date__range=(start, end)).select_related("user")
        if request.query_params.get("user", "").isdigit():
            qs = qs.filter(user_id=int(request.query_params["user"]))
        return Response([att_json(a) for a in qs[:500]])


class LeaveRequestsView(APIView):
    permission_classes = [role_required(*WORKERS)]

    def get(self, request):
        qs = LeaveRequest.objects.select_related("user", "reviewed_by")
        if request.user.role not in ADMINS:
            qs = qs.filter(user=request.user)
        if status := request.query_params.get("status"):
            if status not in LeaveRequest.Status.values:
                raise ValidationError({"status": "Choose a valid leave status"})
            qs = qs.filter(status=status)
        if raw_month := request.query_params.get("month"):
            try:
                start = Date.fromisoformat(f"{raw_month}-01")
            except ValueError:
                raise ValidationError({"month": "Use a month like 2026-11"})
            end = (start.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            qs = qs.filter(start_date__lte=end, end_date__gte=start)
        return Response([leave_json(leave) for leave in qs[:500]])

    @transaction.atomic
    def post(self, request):
        start_raw = request.data.get("startDate", request.data.get("start_date"))
        end_raw = request.data.get("endDate", request.data.get("end_date"))
        if not start_raw or not end_raw:
            raise ValidationError({"dates": "Choose a start date and end date"})
        start = day(start_raw, "startDate")
        end = day(end_raw, "endDate")
        if end < start:
            raise ValidationError({"endDate": "End date must be on or after the start date"})
        if (end - start).days > 62:
            raise ValidationError({"endDate": "A leave request cannot exceed 63 calendar days"})

        reason = request.data.get("reason", "")
        if not isinstance(reason, str):
            raise ValidationError({"reason": "Enter a valid reason"})
        reason = reason.strip()
        if len(reason) > 250:
            raise ValidationError({"reason": "Reason must be 250 characters or fewer"})

        if Attendance.objects.filter(user=request.user, date__range=(start, end)).exists():
            raise ValidationError({"dates": "A leave request cannot include a day with recorded attendance"})
        if LeaveRequest.objects.filter(
            user=request.user,
            status__in=(LeaveRequest.Status.PENDING, LeaveRequest.Status.APPROVED),
            start_date__lte=end,
            end_date__gte=start,
        ).exists():
            raise ValidationError({"dates": "This date range overlaps an existing pending or approved request"})

        leave = LeaveRequest.objects.create(
            user=request.user,
            start_date=start,
            end_date=end,
            reason=reason,
        )
        return Response(leave_json(leave), status=201)


class LeaveRequestDetailView(APIView):
    permission_classes = [role_required(*ADMINS)]

    @transaction.atomic
    def patch(self, request, pk):
        try:
            leave = LeaveRequest.objects.select_for_update().select_related("user", "reviewed_by").get(pk=pk)
        except LeaveRequest.DoesNotExist:
            raise ValidationError({"detail": "Leave request not found"})
        if leave.status != LeaveRequest.Status.PENDING:
            raise ValidationError({"status": "This request has already been reviewed"})
        if leave.user_id == request.user.pk:
            raise PermissionDenied("You cannot review your own leave request.")

        status = request.data.get("status")
        if status not in (LeaveRequest.Status.APPROVED, LeaveRequest.Status.REJECTED):
            raise ValidationError({"status": "Choose approved or rejected"})
        review_note = request.data.get("reviewNote", "")
        if not isinstance(review_note, str):
            raise ValidationError({"reviewNote": "Enter a valid review note"})
        review_note = review_note.strip()
        if len(review_note) > 250:
            raise ValidationError({"reviewNote": "Review note must be 250 characters or fewer"})
        if status == LeaveRequest.Status.APPROVED and Attendance.objects.filter(
            user=leave.user,
            date__range=(leave.start_date, leave.end_date),
        ).exists():
            raise ValidationError({"status": "This request includes a day with recorded attendance"})

        leave.status = status
        leave.review_note = review_note
        leave.reviewed_by = request.user
        leave.reviewed_at = timezone.now()
        leave.save(update_fields=["status", "review_note", "reviewed_by", "reviewed_at"])
        return Response(leave_json(leave))


class MonthlyAttendanceView(APIView):
    """One person's month: attendance, approved leave and day totals."""
    permission_classes = [role_required(*WORKERS)]

    def get(self, request):
        auto_clock_out_expired()
        raw = request.query_params.get("month") or timezone.localdate().strftime("%Y-%m")
        try:
            start = Date.fromisoformat(f"{raw}-01")
        except ValueError:
            raise ValidationError({"month": "Use a month like 2026-11"})
        end = (start.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)

        raw_user = request.query_params.get("user", "").strip()
        if raw_user:
            if request.user.role not in ADMINS:
                raise PermissionDenied("You can only view your own attendance.")
            if not raw_user.isdigit():
                raise ValidationError({"user": "Choose a staff member"})
            try:
                person = User.objects.get(pk=int(raw_user), is_active=True)
            except User.DoesNotExist:
                raise ValidationError({"user": "Staff member not found"})
        else:
            person = request.user

        joined_on = timezone.localtime(person.date_joined).date()

        by_date = {}
        attendance_start = max(start, joined_on)
        records = (
            Attendance.objects.filter(user=person, date__range=(attendance_start, end))
            if attendance_start <= end
            else Attendance.objects.none()
        )
        for a in records.order_by("date", "clock_in", "id"):
            elapsed = max(0, ((a.clock_out or timezone.now()) - a.clock_in).total_seconds() / 3600)
            day_record = by_date.setdefault(a.date, {
                "in": a.clock_in,
                "out": a.clock_out,
                "open": a.clock_out is None,
                "late": a.late_minutes,
                "hours": 0,
            })
            day_record["in"] = min(day_record["in"], a.clock_in)
            if a.clock_out is None:
                day_record["open"] = True
                day_record["out"] = None
            elif day_record["out"] is not None:
                day_record["out"] = max(day_record["out"], a.clock_out)
            day_record["late"] = max(day_record["late"], a.late_minutes)
            day_record["hours"] += elapsed

        leave_requests = LeaveRequest.objects.filter(
            user=person,
            status__in=LeaveRequest.Status.values,
            start_date__lte=end,
            end_date__gte=start,
        ).order_by("start_date", "created_at", "id")
        requested_status = {}
        approved_dates = []
        for leave in leave_requests:
            leave_start = max(start, leave.start_date, joined_on)
            leave_end = min(end, leave.end_date)
            for offset in range((leave_end - leave_start).days + 1):
                leave_date = leave_start + timedelta(days=offset)
                if leave_date.weekday() in WEEKENDS or leave_date.isoformat() in HOLIDAYS:
                    continue
                if leave.status == LeaveRequest.Status.APPROVED:
                    if leave_date not in by_date:
                        approved_dates.append(leave_date)
                elif leave.status == LeaveRequest.Status.PENDING and leave_date not in by_date:
                    requested_status[leave_date] = "PENDING"

        leave_status = {
            leave_date: "CL" if index < 2 else "A"
            for index, leave_date in enumerate(sorted(set(approved_dates)))
        }

        today = timezone.localdate()
        days = []
        counts = {"P": 0, "HD": 0, "CL": 0, "A": 0, "H": 0, "WO": 0}
        for offset in range((end - start).days + 1):
            d = start + timedelta(days=offset)
            a = by_date.get(d)
            holiday = HOLIDAYS.get(d.isoformat(), "")
            before_join = d < joined_on
            if before_join:
                status = ""
            elif a:
                if a["hours"] >= 9:
                    status = "P"
                elif a["open"] and d == today:
                    status = "WORKING"
                else:
                    status = "HD"
            elif holiday:
                status = "H"
            elif d.weekday() in WEEKENDS:
                status = "WO"
            elif d in leave_status:
                status = leave_status[d]
            elif d in requested_status:
                status = requested_status[d]
            elif d <= today:
                status = "A"
            else:
                status = ""
            if status:
                if status in counts:
                    counts[status] += 1
            row = {
                "date": d.isoformat(),
                "day": d.day,
                "future": d > today,
                "today": d == today,
                "beforeJoin": before_join,
                "holiday": holiday,
                "status": status,
            }
            if a:
                row.update({
                    "in": ms(a["in"]),
                    "out": ms(a["out"]),
                    "open": a["open"],
                    "late": a["late"],
                    "hours": round(a["hours"], 2),
                })
            days.append(row)

        return Response({
            "month": start.strftime("%Y-%m"),
            "from": start.isoformat(),
            "to": end.isoformat(),
            "joinDate": joined_on.isoformat(),
            "lead": (start.weekday() + 1) % 7,  # Sunday-first grid
            "user": {"id": person.pk, "name": name_of(person), "role": person.role},
            "days": days,
            "counts": counts,
        })


class TodayView(APIView):
    """Manager's live team board: who is working, late, absent or off."""
    permission_classes = [role_required(*ADMINS)]

    def get(self, request):
        auto_clock_out_expired()
        now = timezone.localtime()
        rows = []
        for u in User.objects.filter(is_active=True, role__in=WORKERS).order_by("role", "first_name"):
            candidates = list(
                Shift.objects.filter(user=u, date__in=(now.date(), now.date() - timedelta(days=1))).order_by("-date", "start")
            )
            shift = None
            start_dt = end_dt = None
            for sh in candidates:
                sh_start, sh_end = shift_bounds(sh)
                sh_start, sh_end = aware(sh_start), aware(sh_end)
                if sh_start <= now <= sh_end:
                    shift, start_dt, end_dt = sh, sh_start, sh_end
                    break
            if shift is None:
                shift = next((sh for sh in candidates if sh.date == now.date()), None)
                if shift:
                    s_dt, e_dt = shift_bounds(shift)
                    start_dt, end_dt = aware(s_dt), aware(e_dt)

            att = Attendance.objects.filter(user=u, date=now.date()).order_by("id").last()
            if att and att.clock_out is None:
                state = "working"
            elif att:
                state = "done"
            elif shift and now > start_dt + timedelta(minutes=GRACE_MINUTES):
                state = "absent" if now > end_dt else "late"
            else:
                state = "scheduled" if shift else "off"
            rows.append({"userId": u.pk, "name": name_of(u), "role": u.role, "state": state,
                         "shift": f"{shift.start:%H:%M}-{shift.end:%H:%M}" if shift else "", "in": ms(att.clock_in) if att else None,
                         "lateMinutes": att.late_minutes if att else 0})
        return Response(rows)