from rest_framework import viewsets, filters, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from .models import Course, CourseAllocation, CourseCoordinatorAssignment
from .serializers import (
    CourseSerializer,
    CourseCreateUpdateSerializer,
    CourseAllocationSerializer,
    CourseCoordinatorAssignmentSerializer,
)


class CourseViewSet(viewsets.ModelViewSet):
    queryset = Course.objects.all()
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['department', 'program', 'course_type', 'is_active']
    search_fields = ['code', 'title', 'description']
    ordering_fields = ['code', 'title', 'credit_hours', 'created_at']
    ordering = ['code']

    def get_queryset(self):
        # By default, only show active courses
        queryset = Course.objects.filter(is_active=True)
        
        # Apply filters from query params
        for field in ['department', 'program', 'course_type']:
            value = self.request.query_params.get(field)
            if value:
                queryset = queryset.filter(**{field: value})
        
        # Allow explicit query for inactive courses
        is_active = self.request.query_params.get('is_active', None)
        if is_active is not None and is_active.lower() == 'false':
            queryset = Course.objects.filter(is_active=False)
        
        return queryset

    def get_serializer_class(self):
        if self.action in ['create', 'update', 'partial_update']:
            return CourseCreateUpdateSerializer
        return CourseSerializer
    
    def destroy(self, request, *args, **kwargs):
        """
        Completely delete course from database
        """
        course = self.get_object()
        course.delete()
        
        return Response(
            {'message': 'Course deleted successfully'},
            status=status.HTTP_204_NO_CONTENT
        )


class CourseAllocationViewSet(viewsets.ModelViewSet):
    queryset = CourseAllocation.objects.all()
    serializer_class = CourseAllocationSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['course', 'faculty', 'department', 'program', 'term', 'section', 'is_active']
    search_fields = ['course__code', 'course__title', 'faculty__user__full_name', 'section']
    ordering_fields = ['created_at', 'course__code', 'section']
    ordering = ['-created_at']

    def get_queryset(self):
        # By default, only show active allocations
        queryset = CourseAllocation.objects.filter(is_active=True)
        
        # Apply filters from query params
        for field in ['course', 'faculty', 'department', 'program', 'term', 'section']:
            value = self.request.query_params.get(field)
            if value:
                queryset = queryset.filter(**{field: value})
        
        # Allow explicit query for inactive allocations
        is_active = self.request.query_params.get('is_active', None)
        if is_active is not None and is_active.lower() == 'false':
            queryset = CourseAllocation.objects.filter(is_active=False)
        
        return queryset
    
    def destroy(self, request, *args, **kwargs):
        """
        Completely delete course allocation from database
        """
        allocation = self.get_object()
        allocation.delete()
        
        return Response(
            {'message': 'Course allocation deleted successfully'},
            status=status.HTTP_204_NO_CONTENT
        )

    @action(detail=False, methods=['get'], url_path='my-courses')
    def my_courses(self, request):
        """
        Get courses allocated to the logged-in faculty member
        """
        user = request.user
        
        # Check if user has a faculty profile
        if not hasattr(user, 'faculty_profile'):
            return Response({
                'detail': 'User does not have a faculty profile',
                'courses': []
            }, status=200)
        
        # Get allocations for this faculty member
        allocations = CourseAllocation.objects.filter(
            faculty=user.faculty_profile,
            is_active=True
        ).select_related(
            'course',
            'course__department',
            'course__program',
            'department',
            'program',
            'term'
        ).order_by('-created_at')
        
        serializer = self.get_serializer(allocations, many=True)
        return Response({
            'count': allocations.count(),
            'results': serializer.data
        })

    @action(detail=False, methods=['get'], url_path='coordinator-assignments')
    def coordinator_assignments(self, request):
        """Return active coordinator-course assignments with optional filters."""
        queryset = CourseCoordinatorAssignment.objects.select_related(
            'course', 'department', 'program', 'coordinator', 'assigned_by'
        ).order_by('-assigned_at')

        # Default to active assignments unless explicitly requested otherwise
        if 'is_active' in request.query_params:
            active_param = request.query_params.get('is_active', 'true').lower()
            if active_param in ('false', '0', 'no'):
                queryset = queryset.filter(is_active=False)
            else:
                queryset = queryset.filter(is_active=True)
        else:
            queryset = queryset.filter(is_active=True)

        for field in ['coordinator', 'course', 'department', 'program', 'term']:
            value = request.query_params.get(field)
            if value not in (None, '', 'null'):
                queryset = queryset.filter(**{field: value})

        serializer = CourseCoordinatorAssignmentSerializer(queryset, many=True)
        return Response({
            'count': queryset.count(),
            'results': serializer.data
        })
