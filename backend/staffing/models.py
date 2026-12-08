# backend/staffing/models.py
from django.conf import settings
from django.db import models
from django.utils import timezone


class TaskTemplate(models.Model):
    """A daily checklist item. Empty assignee applies to every active admin user."""
    title = models.CharField(max_length=120)
    notes = models.CharField(max_length=200, blank=True)
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="+",
    )
    priority = models.CharField(max_length=6, default="normal")
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["id"]


class Task(models.Model):
    title = models.CharField(max_length=120)
    notes = models.CharField(max_length=200, blank=True)
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tasks",
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    date = models.DateField(default=timezone.localdate)
    priority = models.CharField(max_length=6, default="normal")
    done = models.BooleanField(default=False)
    done_at = models.DateTimeField(null=True, blank=True)
    template = models.ForeignKey(
        TaskTemplate,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="tasks",
    )
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["done", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["template", "assignee", "date"],
                name="one_task_per_template_day",
            )
        ]


class Shift(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="shifts",
    )
    date = models.DateField()
    start = models.TimeField()
    end = models.TimeField()
    note = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ["date", "start"]


class Attendance(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="attendance",
    )
    date = models.DateField(default=timezone.localdate)
    clock_in = models.DateTimeField(default=timezone.now)
    clock_out = models.DateTimeField(null=True, blank=True)
    late_minutes = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["-id"]


class LeaveRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="leave_requests",
    )
    start_date = models.DateField()
    end_date = models.DateField()
    reason = models.CharField(max_length=250, blank=True)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.PENDING,
    )
    review_note = models.CharField(max_length=250, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_leave_requests",
    )

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["user", "status", "start_date"]),
        ]


class Complaint(models.Model):
    class Category(models.TextChoices):
        SERVICE = "service", "Service"
        STAFF = "staff", "Staff"
        FOOD = "food", "Food & quality"
        BILLING = "billing", "Billing"
        CLEANLINESS = "cleanliness", "Cleanliness"
        FACILITIES = "facilities", "Facilities"
        OTHER = "other", "Other"

    class Priority(models.TextChoices):
        LOW = "low", "Low"
        NORMAL = "normal", "Normal"
        HIGH = "high", "High"
        URGENT = "urgent", "Urgent"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        IN_PROGRESS = "in_progress", "In progress"
        RESOLVED = "resolved", "Resolved"
        CLOSED = "closed", "Closed"

    submitter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="complaints",
    )
    title = models.CharField(max_length=120)
    description = models.TextField(max_length=3000)
    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.OTHER,
    )
    priority = models.CharField(
        max_length=10,
        choices=Priority.choices,
        default=Priority.NORMAL,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
    )
    resolution = models.TextField(max_length=2000, blank=True)
    image = models.ImageField(upload_to="complaints/", blank=True, null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["status", "-created_at"]),
            models.Index(fields=["submitter", "-created_at"]),
        ]

    @property
    def code(self):
        return f"CMP-{1000 + self.pk}"
