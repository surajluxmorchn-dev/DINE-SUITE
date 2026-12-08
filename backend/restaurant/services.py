
"""Small helpers shared by the restaurant views."""

from django.utils import timezone

from .models import Notification, Order, OrderEvent, Table


# Orders that are really on the floor
# Drafts, paid and cancelled orders are not included.
RUNNING = (
    "new",
    "accepted",
    "preparing",
    "ready",
    "served",
)

CLOSED = (
    "paid",
    "cancelled",
)


def occupancy():
    """
    Returns:
    {table number: running order}

    A combined table points to the same order
    as its main table.
    """
    used = {}

    for order in Order.objects.filter(
        status__in=RUNNING
    ).exclude(table=None):

        used[order.table] = order

    for order in Order.objects.filter(
        status__in=RUNNING
    ).exclude(table=None):

        for table_number in order.combined_with or []:
            used.setdefault(table_number, order)

    return used


def log(order, action, detail="", actor=None):
    OrderEvent.objects.create(
        order=order,
        action=action,
        detail=str(detail)[:300],
        actor=actor,
    )


def notify(kind, message, order=None, role="", user=None):
    Notification.objects.create(
        kind=kind,
        message=message[:200],
        order=order,
        role=role,
        user=user,
    )


def table_label(order):
    if order.order_type == "dine_in" and order.table:
        return f"T{order.table}"

    return (
        "Takeaway"
        if order.order_type == "takeaway"
        else "Delivery"
    )


def sync_status(order, actor=None):
    """
    Work out order status from its items
    and save it only for running orders.
    """

    if order.status not in RUNNING:
        return order

    items = list(order.items.all())

    if not items:
        return order

    item_statuses = {
        item.status for item in items
    }

    if item_statuses == {"served"}:
        new_status = "served"

    elif item_statuses <= {"ready", "served"}:
        new_status = "ready"

    elif (
        "preparing" in item_statuses
        or "ready" in item_statuses
    ):
        new_status = "preparing"

    else:
        new_status = (
            "accepted"
            if order.accepted_at
            else "new"
        )

    if new_status == order.status:
        return order

    now = timezone.now()

    order.status = new_status

    if (
        new_status == "preparing"
        and not order.started_at
    ):
        order.started_at = now

    if new_status == "ready":
        order.ready_at = now

    if new_status == "served":
        order.served_at = now

    order.save()

    log(
        order,
        new_status,
        actor=actor,
    )

    if new_status == "ready":
        where = table_label(order)

        notify(
            "ready",
            f"Order #{order.kot} is ready for {where}",
            order=order,
            user=order.waiter,
        )

    return order


def free_tables(order, status="available"):
    """
    Release the table(s) of an order.

    Paid orders can move to cleaning.
    Cancelled orders can move to available.
    """

    numbers = (
        ([order.table] if order.table else [])
        + list(order.combined_with or [])
    )

    if not numbers:
        return

    Table.objects.filter(
        number__in=numbers
    ).exclude(
        status="out_of_service"
    ).update(
        status=status,
        reserved_for="",
        reserved_at="",
    )
