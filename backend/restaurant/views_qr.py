from django.db import transaction
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import ValidationError

from .models import MenuItem, Order, OrderItem, Table
from .services import log, notify, occupancy
from .views import clean_text, menu_json, new_row, parse_lines, send_to_kitchen, order_json


class QrTablesView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        tables = [
            {"number": table.number, "seats": table.seats, "floor": table.floor}
            for table in Table.objects.exclude(status__in=("cleaning", "out_of_service"))
        ]
        return Response(tables)


class QrMenuView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        items = MenuItem.objects.filter(
            archived=False,
            available=True,
            stock_count__gt=0,
        )
        return Response([menu_json(item) for item in items])


class QrOrdersView(APIView):
    permission_classes = [AllowAny]

    @transaction.atomic
    def post(self, request):
        data = request.data
        try:
            table_number = int(data.get("table"))
        except (TypeError, ValueError):
            raise ValidationError({"table": "Select a valid table"})

        table = Table.objects.filter(number=table_number).first()
        if not table:
            raise ValidationError({"table": "Table not found"})
        if table.status in ("cleaning", "out_of_service"):
            raise ValidationError({"table": "This table is not ready for QR orders"})

        lines = parse_lines(data.get("items"))
        customer_name = clean_text(data.get("customerName"), 80)
        customer_phone = clean_text(data.get("customerPhone"), 20)
        guests = data.get("guests", 1)
        try:
            guests = int(guests)
        except (TypeError, ValueError):
            guests = 1
        if guests < 1:
            guests = 1

        existing = occupancy().get(table_number)
        if existing:
            order = existing
            rows = [new_row(order, line) for line in lines]
            order.customer_name = order.customer_name or customer_name
            order.customer_phone = order.customer_phone or customer_phone
            order.guests = max(order.guests, guests)
            order.accepted_at = None
            order.bill_requested = False
            order.status = "new"
            order.save(update_fields=["customer_name", "customer_phone", "guests", "accepted_at", "bill_requested", "status"])
            for row in rows:
                row.save()
            log(order, "items_added", f"{len(rows)} QR order items", None)
            notify("new_order", f"QR items added to #{order.kot} (T{table_number})", order=order, role="kitchen")
        else:
            order = Order.objects.create(
                table=table_number,
                order_type="dine_in",
                waiter=None,
                guests=guests,
                customer_name=customer_name,
                customer_phone=customer_phone,
                status="new",
            )
            order_items = [new_row(order, line) for line in lines]
            OrderItem.objects.bulk_create(order_items)
            send_to_kitchen(order, None)

        order.refresh_from_db()
        return Response(order_json(order), status=201)
