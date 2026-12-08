from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import role_required
from restaurant.services import notify
from restaurant.views import clean_text, ms

from .models import Complaint

User = get_user_model()
ADMINS = ("manager", "owner")
ALL_ROLES = ("owner", "manager", "admin", "waiter", "kitchen", "cashier")


def name_of(user):
    return user.first_name or user.username


MAX_COMPLAINT_IMAGE_SIZE = 5 * 1024 * 1024


def complaint_json(complaint, request=None):
    return {
        "id": complaint.id,
        "code": complaint.code,
        "title": complaint.title,
        "description": complaint.description,
        "category": complaint.category,
        "priority": complaint.priority,
        "status": complaint.status,
        "resolution": complaint.resolution,
        "imageUrl": (
            request.build_absolute_uri(complaint.image.url)
            if request and complaint.image
            else ""
        ),
        "submitter": {
            "id": complaint.submitter_id,
            "name": name_of(complaint.submitter),
            "role": complaint.submitter.role,
        },
        "createdAt": ms(complaint.created_at),
        "updatedAt": ms(complaint.updated_at),
        "resolvedAt": ms(complaint.resolved_at),
    }


class ComplaintsView(APIView):
    permission_classes = [role_required(*ALL_ROLES)]
    parser_classes = (JSONParser, FormParser, MultiPartParser)

    def get(self, request):
        queryset = Complaint.objects.select_related("submitter")
        if request.user.role not in ADMINS:
            queryset = queryset.filter(submitter=request.user)
        elif request.query_params.get("mine") == "1":
            queryset = queryset.filter(submitter=request.user)

        status = request.query_params.get("status", "")
        if status in Complaint.Status.values:
            queryset = queryset.filter(status=status)

        category = request.query_params.get("category", "")
        if category in Complaint.Category.values:
            queryset = queryset.filter(category=category)

        query = clean_text(request.query_params.get("q"), 120)
        if query:
            queryset = queryset.filter(title__icontains=query) | queryset.filter(description__icontains=query)

        return Response([complaint_json(item, request) for item in queryset[:200]])

    @transaction.atomic
    def post(self, request):
        title = clean_text(request.data.get("title"), 120)
        description = clean_text(request.data.get("description"), 3000)
        category = request.data.get("category", Complaint.Category.OTHER)
        priority = request.data.get("priority", Complaint.Priority.NORMAL)

        if len(title) < 3:
            raise ValidationError({"title": "Title must be at least 3 characters"})
        if len(description) < 10:
            raise ValidationError({"description": "Please add at least 10 characters"})
        if category not in Complaint.Category.values:
            raise ValidationError({"category": "Choose a valid category"})
        if priority not in Complaint.Priority.values:
            raise ValidationError({"priority": "Choose a valid priority"})

        image = request.FILES.get("image")
        if image and image.size > MAX_COMPLAINT_IMAGE_SIZE:
            raise ValidationError({"image": "Image must be 5 MB or smaller"})
        if image:
            image = serializers.ImageField().run_validation(image)

        complaint = Complaint.objects.create(
            submitter=request.user,
            title=title,
            description=description,
            category=category,
            priority=priority,
            image=image,
        )
        notify(
            "complaint",
            f"New complaint {complaint.code}: {complaint.title}",
            role="owner",
        )
        return Response(complaint_json(complaint, request), status=201)


class ComplaintDetailView(APIView):
    permission_classes = [role_required(*ALL_ROLES)]

    def get_object(self, request, pk):
        try:
            complaint = Complaint.objects.select_related("submitter").get(pk=pk)
        except Complaint.DoesNotExist:
            raise ValidationError({"detail": "Complaint not found"})
        if request.user.role not in ADMINS and complaint.submitter_id != request.user.pk:
            raise PermissionDenied("This is not your complaint")
        return complaint

    def get(self, request, pk):
        return Response(complaint_json(self.get_object(request, pk), request))

    @transaction.atomic
    def patch(self, request, pk):
        if request.user.role not in ADMINS:
            raise PermissionDenied("Only a manager or owner can update complaints")

        complaint = self.get_object(request, pk)
        old_status = complaint.status

        if "status" in request.data:
            status = request.data["status"]
            if status not in Complaint.Status.values:
                raise ValidationError({"status": "Choose a valid status"})
            complaint.status = status

        if "priority" in request.data:
            priority = request.data["priority"]
            if priority not in Complaint.Priority.values:
                raise ValidationError({"priority": "Choose a valid priority"})
            complaint.priority = priority

        if "resolution" in request.data:
            complaint.resolution = clean_text(request.data["resolution"], 2000)

        if complaint.status in (Complaint.Status.RESOLVED, Complaint.Status.CLOSED):
            if not complaint.resolution:
                raise ValidationError({"resolution": "Add a resolution before closing this complaint"})
            if not complaint.resolved_at:
                complaint.resolved_at = timezone.now()
        else:
            complaint.resolved_at = None

        complaint.updated_at = timezone.now()
        complaint.save()

        if old_status != complaint.status:
            notify(
                "complaint",
                f"Complaint {complaint.code} is now {complaint.get_status_display()}",
                user=complaint.submitter,
            )
        return Response(complaint_json(complaint, request))
