from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import CourseViewSet, CourseAllocationViewSet

router = DefaultRouter()
router.register(r'allocations', CourseAllocationViewSet, basename='course-allocation')
router.register(r'', CourseViewSet, basename='course')

urlpatterns = [
    path('', include(router.urls)),
]
