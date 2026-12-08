from datetime import datetime, time, timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from restaurant.models import Bill, MenuItem, Order, OrderItem, Payment
from staffing.models import Shift


class ShiftSummaryTests(TestCase):
    def setUp(self):
        self.manager = User.objects.create_user(
            username="shift-manager",
            password="test-password",
            role="manager",
        )
        self.menu_item = MenuItem.objects.create(
            name="Shift test dish",
            category="Mains",
            price=Decimal("100.00"),
            gst_pct=Decimal("0"),
        )
        self.client = APIClient()
        self.client.force_authenticate(self.manager)

    def datetime_on(self, day, hour, minute=0):
        return timezone.make_aware(datetime.combine(day, time(hour, minute)))

    def add_paid_bill(self, paid_at, method="cash", ordered_at=None):
        order = Order.objects.create(
            waiter=self.manager,
            status=Order.Status.PAID,
            created_at=ordered_at or paid_at,
        )
        OrderItem.objects.create(
            order=order,
            menu_item=self.menu_item,
            name=self.menu_item.name,
            price=Decimal("100.00"),
            gst_pct=Decimal("0"),
            qty=1,
        )
        bill = Bill.objects.create(
            order=order,
            status=Bill.Status.PAID,
            paid_at=paid_at,
            tax_pct=Decimal("0"),
            service_pct=Decimal("0"),
        )
        Payment.objects.create(
            bill=bill,
            method=method,
            amount=Decimal("100.00"),
            received_by=self.manager,
            created_at=paid_at,
        )
        return bill

    def get_summary(self, start, end, period):
        return self.client.get(
            "/api/reports/summary/",
            {
                "range": "custom",
                "from": start.isoformat(),
                "to": end.isoformat(),
                "shift": period,
            },
        )

    def test_night_bills_after_midnight_stay_on_the_scheduled_shift_date(self):
        shift_date = timezone.localdate() - timedelta(days=2)
        Shift.objects.create(
            user=self.manager,
            date=shift_date,
            start=time(20, 30),
            end=time(4, 30),
        )
        self.add_paid_bill(self.datetime_on(shift_date, 22, 15))
        self.add_paid_bill(
            self.datetime_on(shift_date + timedelta(days=1), 7, 10),
            "upi",
            ordered_at=self.datetime_on(shift_date + timedelta(days=1), 3, 10),
        )
        self.add_paid_bill(
            self.datetime_on(shift_date + timedelta(days=1), 4, 45),
            ordered_at=self.datetime_on(shift_date + timedelta(days=1), 4, 45),
        )

        response = self.get_summary(shift_date, shift_date, "night")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data["orders"], response.data["revenue"]), (2, 200.0))
        self.assertEqual(
            response.data["daily"],
            [{"date": shift_date.isoformat(), "revenue": 200.0, "orders": 2}],
        )
        self.assertEqual(response.data["byMethod"]["upi"], 100.0)
        self.assertEqual(response.data["hourly"][3]["orders"], 1)

    def test_range_includes_each_scheduled_night_and_excludes_unscheduled_days(self):
        first_date = timezone.localdate() - timedelta(days=4)
        second_date = first_date + timedelta(days=1)
        for day in (first_date, second_date):
            Shift.objects.create(
                user=self.manager,
                date=day,
                start=time(19, 0),
                end=time(5, 0),
            )
        self.add_paid_bill(self.datetime_on(first_date, 23))
        self.add_paid_bill(self.datetime_on(second_date, 22))
        self.add_paid_bill(self.datetime_on(second_date + timedelta(days=1), 12))

        response = self.get_summary(first_date, second_date, "night")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data["orders"], response.data["revenue"]), (2, 200.0))
        self.assertEqual(
            [row["orders"] for row in response.data["daily"]],
            [1, 1],
        )

    def test_morning_bills_use_the_configured_manager_shift_window(self):
        shift_date = timezone.localdate() - timedelta(days=1)
        Shift.objects.create(
            user=self.manager,
            date=shift_date,
            start=time(8, 30),
            end=time(16, 30),
        )
        self.add_paid_bill(self.datetime_on(shift_date, 10))
        self.add_paid_bill(self.datetime_on(shift_date, 17))

        response = self.get_summary(shift_date, shift_date, "morning")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data["orders"], response.data["revenue"]), (1, 100.0))

    def test_both_shift_filter_includes_previous_night_and_current_morning_only(self):
        night_date = timezone.localdate() - timedelta(days=1)
        morning_date = timezone.localdate()
        Shift.objects.create(
            user=self.manager,
            date=night_date,
            start=time(19, 0),
            end=time(5, 0),
        )
        Shift.objects.create(
            user=self.manager,
            date=morning_date,
            start=time(8, 0),
            end=time(16, 0),
        )
        Shift.objects.create(
            user=self.manager,
            date=night_date,
            start=time(8, 0),
            end=time(16, 0),
        )
        Shift.objects.create(
            user=self.manager,
            date=morning_date,
            start=time(19, 0),
            end=time(5, 0),
        )
        self.add_paid_bill(
            self.datetime_on(night_date + timedelta(days=1), 6),
            ordered_at=self.datetime_on(night_date, 22),
        )
        self.add_paid_bill(self.datetime_on(morning_date, 10))
        self.add_paid_bill(self.datetime_on(night_date, 10))
        self.add_paid_bill(self.datetime_on(morning_date, 22))

        response = self.get_summary(night_date, morning_date, "both")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(
            (response.data["orders"], response.data["revenue"]),
            (2, 200.0),
        )
        self.assertEqual([row["orders"] for row in response.data["daily"]], [1, 1])
