from django.urls import path

from . import views

urlpatterns = [
    path("inventory/items/", views.ItemsView.as_view()),
    path("inventory/items/<int:pk>/", views.ItemDetailView.as_view()),
    path("inventory/items/<int:pk>/move/", views.MoveView.as_view()),
    path("inventory/movements/", views.MovementsView.as_view()),
    path("inventory/suppliers/", views.SuppliersView.as_view()),
    path("inventory/suppliers/<int:pk>/", views.SupplierDetailView.as_view()),
    path("inventory/summary/", views.SummaryView.as_view()),
]
