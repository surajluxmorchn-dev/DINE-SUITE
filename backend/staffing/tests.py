from datetime import datetime, timedelta
from io import BytesIO
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import User
from staffing.models import Attendance, Complaint, LeaveRequest, Shift


class ManagerShiftSchedulingPermissionsTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="shift-owner",
            password="test-password",
            role="owner",
        )
        self.manager = User.objects.create_user(
            username="shift-manager",
            password="test-password",
            role="manager",
        )
        self.next_manager = User.objects.create_user(
            username="next-manager",
            password="test-password",
            role="manager",
        )
        self.waiter = User.objects.create_user(
            username="shift-waiter",
            password="test-password",
            role="waiter",
        )

    def client_as(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def shift_payload(self, user):
        return {
            "userId": user.pk,
            "date": timezone.localdate().isoformat(),
            "start": "09:00",
            "end": "17:00",
        }

    def test_only_owner_can_schedule_or_remove_manager_shifts(self):
        manager_client = self.client_as(self.manager)
        owner_client = self.client_as(self.owner)

        denied = manager_client.post(
            "/api/staff/shifts/",
            self.shift_payload(self.next_manager),
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

        created = owner_client.post(
            "/api/staff/shifts/",
            self.shift_payload(self.next_manager),
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        shift_id = created.data["id"]

        denied_delete = manager_client.delete(f"/api/staff/shifts/{shift_id}/")
        self.assertEqual(denied_delete.status_code, 403)
        self.assertTrue(Shift.objects.filter(pk=shift_id).exists())

        self.assertEqual(owner_client.delete(f"/api/staff/shifts/{shift_id}/").status_code, 204)

    def test_manager_can_still_schedule_non_manager_staff(self):
        response = self.client_as(self.manager).post(
            "/api/staff/shifts/",
            self.shift_payload(self.waiter),
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)

    def test_owner_shifts_are_excluded_from_shift_views_and_role_counts(self):
        today = timezone.localdate()
        owner_shift = Shift.objects.create(
            user=self.owner,
            date=today,
            start="09:00",
            end="17:00",
        )
        client = self.client_as(self.owner)

        list_response = client.get(
            f"/api/staff/shifts/?from={today.isoformat()}&to={today.isoformat()}"
        )
        dashboard_response = client.get(
            f"/api/staff/shift-dashboard/?from={today.isoformat()}&to={today.isoformat()}&role=all"
        )

        self.assertEqual(list_response.status_code, 200, list_response.data)
        self.assertEqual(dashboard_response.status_code, 200, dashboard_response.data)
        self.assertNotIn(owner_shift.pk, [row["id"] for row in list_response.data])
        self.assertNotIn(owner_shift.pk, [row["id"] for row in dashboard_response.data["shifts"]])
        self.assertNotIn("owner", [row["role"] for row in dashboard_response.data["roles"]])
        self.assertEqual(dashboard_response.data["summary"]["total"], 0)


class MonthlyAttendanceTests(TestCase):
    def setUp(self):
        joined_at = timezone.make_aware(datetime(2025, 1, 15, 9, 0))
        self.worker = User.objects.create_user(
            username="attendance-worker",
            password="test-password",
            role="cashier",
            date_joined=joined_at,
        )
        self.other_worker = User.objects.create_user(
            username="other-attendance-worker",
            password="test-password",
            role="waiter",
        )
        self.manager = User.objects.create_user(
            username="attendance-manager",
            password="test-password",
            role="manager",
        )
        self.join_date = timezone.localtime(joined_at).date()
        clock_in = timezone.make_aware(datetime(2025, 1, 15, 9, 0))
        clock_out = timezone.make_aware(datetime(2025, 1, 15, 17, 0))
        Attendance.objects.create(
            user=self.worker,
            date=self.join_date,
            clock_in=clock_in,
            clock_out=clock_out,
        )

    def client_as(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def test_worker_sees_own_month_and_dates_before_joining_are_unmarked(self):
        response = self.client_as(self.worker).get(
            "/api/staff/attendance/summary/?month=2025-01"
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["joinDate"], self.join_date.isoformat())
        days = {day["date"]: day for day in response.data["days"]}
        self.assertTrue(days["2025-01-14"]["beforeJoin"])
        self.assertEqual(days["2025-01-14"]["status"], "")
        self.assertEqual(days["2025-01-15"]["status"], "HD")
        self.assertEqual(days["2025-01-16"]["status"], "A")

    def test_today_without_check_in_is_absent(self):
        today = datetime(2025, 1, 20).date()
        worker = User.objects.create_user(
            username="today-absent-worker",
            password="test-password",
            role="cashier",
            date_joined=timezone.make_aware(datetime(2025, 1, 20, 9, 0)),
        )

        with patch("staffing.views.timezone.localdate", return_value=today):
            response = self.client_as(worker).get(
                "/api/staff/attendance/summary/?month=2025-01"
            )

        self.assertEqual(response.status_code, 200, response.data)
        days = {day["date"]: day for day in response.data["days"]}
        self.assertEqual(days["2025-01-20"]["status"], "A")

    def test_checkout_before_nine_hours_is_half_day(self):
        Attendance.objects.create(
            user=self.worker,
            date="2025-01-16",
            clock_in=timezone.make_aware(datetime(2025, 1, 16, 9, 0)),
            clock_out=timezone.make_aware(datetime(2025, 1, 16, 17, 59)),
        )

        response = self.client_as(self.worker).get(
            "/api/staff/attendance/summary/?month=2025-01"
        )

        self.assertEqual(response.status_code, 200, response.data)
        days = {day["date"]: day for day in response.data["days"]}
        self.assertEqual(days["2025-01-16"]["hours"], 8.98)
        self.assertEqual(days["2025-01-16"]["status"], "HD")

    def test_nine_hours_present_and_multiple_sessions_are_summed(self):
        Attendance.objects.create(
            user=self.worker,
            date="2025-01-16",
            clock_in=timezone.make_aware(datetime(2025, 1, 16, 9, 0)),
            clock_out=timezone.make_aware(datetime(2025, 1, 16, 18, 0)),
        )
        Attendance.objects.create(
            user=self.worker,
            date="2025-01-17",
            clock_in=timezone.make_aware(datetime(2025, 1, 17, 9, 0)),
            clock_out=timezone.make_aware(datetime(2025, 1, 17, 13, 0)),
        )
        Attendance.objects.create(
            user=self.worker,
            date="2025-01-17",
            clock_in=timezone.make_aware(datetime(2025, 1, 17, 14, 0)),
            clock_out=timezone.make_aware(datetime(2025, 1, 17, 19, 0)),
        )

        response = self.client_as(self.worker).get(
            "/api/staff/attendance/summary/?month=2025-01"
        )

        self.assertEqual(response.status_code, 200, response.data)
        days = {day["date"]: day for day in response.data["days"]}
        self.assertEqual(days["2025-01-16"]["status"], "P")
        self.assertEqual(days["2025-01-17"]["status"], "P")
        self.assertEqual(days["2025-01-17"]["hours"], 9)

    def test_two_approved_leaves_are_cl_and_later_approved_leave_is_absent(self):
        for day in (20, 21, 22):
            LeaveRequest.objects.create(
                user=self.worker,
                start_date=f"2025-01-{day}",
                end_date=f"2025-01-{day}",
                status=LeaveRequest.Status.APPROVED,
            )
        LeaveRequest.objects.create(
            user=self.worker,
            start_date="2025-01-23",
            end_date="2025-01-23",
            status=LeaveRequest.Status.PENDING,
        )
        LeaveRequest.objects.create(
            user=self.worker,
            start_date="2025-01-24",
            end_date="2025-01-24",
            status=LeaveRequest.Status.REJECTED,
        )

        response = self.client_as(self.worker).get(
            "/api/staff/attendance/summary/?month=2025-01"
        )

        self.assertEqual(response.status_code, 200, response.data)
        days = {day["date"]: day for day in response.data["days"]}
        self.assertEqual(days["2025-01-20"]["status"], "CL")
        self.assertEqual(days["2025-01-21"]["status"], "CL")
        self.assertEqual(days["2025-01-22"]["status"], "A")
        self.assertEqual(days["2025-01-23"]["status"], "PENDING")
        self.assertEqual(days["2025-01-24"]["status"], "A")
        self.assertEqual(response.data["counts"]["CL"], 2)

    def test_staff_requests_leave_and_manager_approves_it(self):
        worker_client = self.client_as(self.worker)
        manager_client = self.client_as(self.manager)
        submitted = worker_client.post(
            "/api/staff/leave-requests/",
            {
                "startDate": "2025-01-20",
                "endDate": "2025-01-20",
                "reason": "Personal",
            },
            format="json",
        )
        self.assertEqual(submitted.status_code, 201, submitted.data)

        pending = manager_client.get("/api/staff/leave-requests/?status=pending")
        self.assertEqual(pending.status_code, 200, pending.data)
        self.assertEqual(len(pending.data), 1)
        denied = worker_client.patch(
            f"/api/staff/leave-requests/{submitted.data['id']}/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

        approved = manager_client.patch(
            f"/api/staff/leave-requests/{submitted.data['id']}/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertEqual(approved.data["status"], "approved")

        summary = worker_client.get(
            "/api/staff/attendance/summary/?month=2025-01"
        )
        days = {day["date"]: day for day in summary.data["days"]}
        self.assertEqual(days["2025-01-20"]["status"], "CL")

    def test_staff_cannot_submit_overlapping_pending_or_approved_leave(self):
        client = self.client_as(self.worker)
        payload = {
            "startDate": "2025-01-20",
            "endDate": "2025-01-21",
        }
        first = client.post("/api/staff/leave-requests/", payload, format="json")
        second = client.post("/api/staff/leave-requests/", payload, format="json")

        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 400, second.data)

    def test_admin_can_select_staff_but_workers_cannot_view_another_person(self):
        manager_client = self.client_as(self.manager)
        admin_response = manager_client.get(
            f"/api/staff/attendance/summary/?user={self.worker.pk}&month=2025-01"
        )
        self.assertEqual(admin_response.status_code, 200, admin_response.data)
        self.assertEqual(admin_response.data["user"]["id"], self.worker.pk)

        self_response = manager_client.get(
            "/api/staff/attendance/summary/?month=2025-01"
        )
        self.assertEqual(self_response.status_code, 200, self_response.data)
        self.assertEqual(self_response.data["user"]["id"], self.manager.pk)

        denied = self.client_as(self.worker).get(
            f"/api/staff/attendance/summary/?user={self.other_worker.pk}&month=2025-01"
        )
        self.assertEqual(denied.status_code, 403)


class AutomaticClockOutTests(TestCase):
    def setUp(self):
        self.worker = User.objects.create_user(
            username="auto-clockout-worker",
            password="test-password",
            role="cashier",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.worker)

    def test_open_attendance_clocks_out_at_twelve_hour_limit(self):
        now = timezone.now().replace(microsecond=0)
        clock_in = now - timedelta(hours=12, minutes=5)
        attendance = Attendance.objects.create(
            user=self.worker,
            date=timezone.localtime(clock_in).date(),
            clock_in=clock_in,
        )

        with patch("staffing.services.timezone.now", return_value=now):
            response = self.client.get(
                f"/api/staff/me/?from={attendance.date.isoformat()}&to={timezone.localtime(now).date().isoformat()}"
            )

        self.assertEqual(response.status_code, 200, response.data)
        attendance.refresh_from_db()
        expected_out = clock_in + timedelta(hours=12)
        self.assertEqual(attendance.clock_out, expected_out)
        self.assertIsNone(response.data["open"])
        record = next(row for row in response.data["history"] if row["id"] == attendance.pk)
        self.assertFalse(record["open"])
        self.assertEqual(record["hours"], 12)

    def test_attendance_under_twelve_hours_remains_open(self):
        now = timezone.now().replace(microsecond=0)
        clock_in = now - timedelta(hours=11, minutes=59)
        attendance = Attendance.objects.create(
            user=self.worker,
            date=timezone.localtime(clock_in).date(),
            clock_in=clock_in,
        )

        with patch("staffing.services.timezone.now", return_value=now):
            response = self.client.get(
                f"/api/staff/me/?from={attendance.date.isoformat()}&to={timezone.localtime(now).date().isoformat()}"
            )

        self.assertEqual(response.status_code, 200, response.data)
        attendance.refresh_from_db()
        self.assertIsNone(attendance.clock_out)
        self.assertEqual(response.data["open"]["id"], attendance.pk)


class ComplaintAttachmentTests(TestCase):
    def setUp(self):
        self.worker = User.objects.create_user(
            username="complaint-worker",
            password="test-password",
            role="waiter",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.worker)

    def complaint_payload(self):
        return {
            "title": "Damaged table",
            "description": "The table has a broken edge that needs repair.",
            "category": "service",
            "priority": "normal",
        }

    def test_staff_can_submit_complaint_with_image_attachment(self):
        image_bytes = BytesIO()
        Image.new("RGB", (4, 4), color="red").save(image_bytes, format="PNG")
        image = SimpleUploadedFile(
            "table.png",
            image_bytes.getvalue(),
            content_type="image/png",
        )

        response = self.client.post(
            "/api/complaints/",
            {**self.complaint_payload(), "image": image},
            format="multipart",
        )

        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(response.data["imageUrl"].endswith(".png"))
        complaint = Complaint.objects.get(pk=response.data["id"])
        self.addCleanup(complaint.image.delete, save=False)
        self.assertTrue(complaint.image.name.startswith("complaints/"))

    def test_complaint_image_attachment_is_limited_to_five_megabytes(self):
        image = SimpleUploadedFile(
            "large.png",
            b"x" * (5 * 1024 * 1024 + 1),
            content_type="image/png",
        )

        response = self.client.post(
            "/api/complaints/",
            {**self.complaint_payload(), "image": image},
            format="multipart",
        )

        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("image", response.data)
