from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Faculty
from .serializers import FacultySerializer, FacultyCreateSerializer


class FacultyViewSet(viewsets.ModelViewSet):
    queryset = Faculty.objects.all()
    permission_classes = [permissions.IsAuthenticated]
    
    def get_serializer_class(self):
        if self.action == 'create':
            return FacultyCreateSerializer
        return FacultySerializer
    
    def get_queryset(self):
        queryset = Faculty.objects.select_related('user', 'department', 'program').filter(is_active=True)
        
        # Filter by department
        department_id = self.request.query_params.get('department', None)
        if department_id:
            queryset = queryset.filter(department_id=department_id)
        
        # Filter by program
        program_id = self.request.query_params.get('program', None)
        if program_id:
            queryset = queryset.filter(program_id=program_id)
        
        # Allow explicit query for inactive faculty (for admin purposes)
        is_active = self.request.query_params.get('is_active', None)
        if is_active is not None:
            if is_active.lower() == 'false':
                queryset = Faculty.objects.select_related('user', 'department', 'program').filter(is_active=False)
            # Otherwise keep the default filter(is_active=True)
        
        return queryset
    
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        faculty = serializer.save()
        
        # Return full faculty details
        output_serializer = FacultySerializer(faculty)
        return Response(output_serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'], url_path='my-profile')
    def my_profile(self, request):
        """
        Get the faculty profile for the logged-in user
        Endpoint: /api/faculty/my-profile/
        """
        user = request.user
        
        # Check if user has faculty profile
        if not hasattr(user, 'faculty_profile'):
            return Response({
                'detail': 'User does not have a faculty profile'
            }, status=status.HTTP_404_NOT_FOUND)
        
        serializer = FacultySerializer(user.faculty_profile)
        return Response(serializer.data)

    @action(detail=False, methods=['put', 'patch'], url_path='update-profile')
    def update_profile(self, request):
        """
        Update the faculty profile for the logged-in user
        Endpoint: /api/faculty/update-profile/
        """
        user = request.user
        
        # Check if user has faculty profile
        if not hasattr(user, 'faculty_profile'):
            return Response({
                'detail': 'User does not have a faculty profile'
            }, status=status.HTTP_404_NOT_FOUND)
        
        faculty = user.faculty_profile
        serializer = FacultySerializer(
            faculty, 
            data=request.data, 
            partial=True
        )
        
        if serializer.is_valid():
            serializer.save()
            return Response({
                'message': 'Profile updated successfully',
                'data': serializer.data
            })
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, *args, **kwargs):
        """
        Completely delete faculty and associated user from database
        """
        faculty = self.get_object()
        user = faculty.user
        
        # Delete the faculty record (this will cascade delete due to OneToOneField)
        faculty.delete()
        
        # Also delete the associated user account
        user.delete()
        
        return Response(
            {'message': 'Faculty and associated user deleted successfully'},
            status=status.HTTP_204_NO_CONTENT
        )
