
from django.urls import path
from . import views, views_floor as f, views_menu as mm, views_settings as st
from . import views_qr

urlpatterns = [
    # Public QR ordering
    path("qr/tables/", views_qr.QrTablesView.as_view(), name="qr-tables"),
    path("qr/menu/", views_qr.QrMenuView.as_view(), name="qr-menu"),
    path("qr/orders/", views_qr.QrOrdersView.as_view(), name="qr-orders"),

    # Menu
    path("menu/", views.MenuView.as_view(), name="menu"),
    path(
        "menu/<int:pk>/availability/",
        f.MenuAvailabilityView.as_view(),
        name="menu-availability"
    ),

    # Restaurant settings
    path("settings/", st.SettingsView.as_view(), name="settings"),

    # Menu & Pricing (manager / owner)
    path("menu/admin/", mm.MenuAdminView.as_view(), name="menu-admin"),
    path("menu/admin/<int:pk>/", mm.MenuAdminDetailView.as_view(), name="menu-admin-detail"),
    path("menu/changes/", mm.MenuChangesView.as_view(), name="menu-changes"),

    # Tables
    path("tables/", f.TablesView.as_view(), name="tables"),
    path("tables/<int:number>/", f.TableDetailView.as_view(), name="table-detail"),
    path(
        "tables/<int:number>/status/",
        f.TableStatusView.as_view(),
        name="table-status"
    ),

    # Orders
    path("orders/", views.OrdersView.as_view(), name="orders"),
    path("orders/<int:pk>/", views.OrderDetailView.as_view(), name="order-detail"),
    path("orders/<int:pk>/items/", views.OrderItemsView.as_view(), name="order-items"),
    path(
        "orders/<int:pk>/items/<int:line>/status/",
        f.ItemStatusView.as_view(),
        name="item-status"
    ),
    path("orders/<int:pk>/status/", views.OrderStatusView.as_view(), name="order-status"),
    path("orders/<int:pk>/send/", views.OrderSendView.as_view(), name="order-send"),
    path("orders/<int:pk>/transfer/", f.TransferView.as_view(), name="order-transfer"),
    path("orders/<int:pk>/combine/", f.CombineView.as_view(), name="order-combine"),
    path("orders/<int:pk>/request-bill/", f.RequestBillView.as_view(), name="request-bill"),
    path("orders/<int:pk>/serve/", f.ServeView.as_view(), name="order-serve"),
    path("orders/<int:pk>/hold/", f.HoldView.as_view(), name="order-hold"),
    path("orders/<int:pk>/cancel/", f.KitchenCancelView.as_view(), name="order-cancel"),

    # Kitchen
    path("kitchen/prep-times/", f.PrepTimesView.as_view(), name="prep-times"),
    path("kitchen/stock/", f.KitchenStockView.as_view(), name="kitchen-stock"),

    # Notifications
    path("notifications/", f.NotificationsView.as_view(), name="notifications"),

    # Bills
    path("bills/", views.BillsView.as_view(), name="bills"),
    path("bills/summary/", views.BillSummaryView.as_view(), name="bill-summary"),
    path("bills/<int:pk>/", views.BillDetailView.as_view(), name="bill-detail"),
    path("bills/<int:pk>/pay/", views.BillPayView.as_view(), name="bill-pay"),
    path("bills/<int:pk>/cancel/", views.BillCancelView.as_view(), name="bill-cancel"),

    # Audit
    path("audit/", views.AuditView.as_view(), name="audit"),
]
