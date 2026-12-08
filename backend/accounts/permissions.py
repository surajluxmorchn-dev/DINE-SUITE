from rest_framework.permissions import BasePermission

# who can create which roles
CAN_CREATE = {
    "owner": ["manager", "admin", "waiter", "kitchen", "cashier"],
    "manager": ["admin", "waiter", "kitchen", "cashier"],
}


def role_required(*roles):
    class HasRole(BasePermission):
        message = "You do not have access to this."

        def has_permission(self, request, view):
            u = request.user
            return bool(u and u.is_authenticated and u.role in roles)

    return HasRole
