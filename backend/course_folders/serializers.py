from rest_framework import serializers
from .models import (
    CourseFolder, FolderComponent, Assessment, CourseLogEntry,
    AuditAssignment, FolderStatusHistory, Notification
)
from courses.serializers import CourseSerializer, CourseAllocationSerializer
from users.serializers import UserSerializer
from terms.serializers import TermSerializer
from departments.serializers import DepartmentSerializer
from programs.serializers import ProgramSerializer


class AssessmentSerializer(serializers.ModelSerializer):
    """Serializer for Assessment model"""
    
    class Meta:
        model = Assessment
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at')


class CourseLogEntrySerializer(serializers.ModelSerializer):
    """Serializer for CourseLogEntry model"""
    
    class Meta:
        model = CourseLogEntry
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at')


class FolderComponentSerializer(serializers.ModelSerializer):
    """Serializer for FolderComponent model"""
    uploaded_by_details = UserSerializer(source='uploaded_by', read_only=True)
    
    class Meta:
        model = FolderComponent
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'file_size', 'uploaded_by')


class AuditAssignmentSerializer(serializers.ModelSerializer):
    """Serializer for AuditAssignment model"""
    auditor_details = UserSerializer(source='auditor', read_only=True)
    assigned_by_details = UserSerializer(source='assigned_by', read_only=True)
    
    class Meta:
        model = AuditAssignment
        fields = '__all__'
        read_only_fields = ('assigned_at', 'feedback_submitted_at')


class FolderStatusHistorySerializer(serializers.ModelSerializer):
    """Serializer for FolderStatusHistory model"""
    changed_by_details = UserSerializer(source='changed_by', read_only=True)
    
    class Meta:
        model = FolderStatusHistory
        fields = '__all__'
        read_only_fields = ('created_at',)


class NotificationSerializer(serializers.ModelSerializer):
    """Serializer for Notification model"""
    
    class Meta:
        model = Notification
        fields = '__all__'
        read_only_fields = ('created_at',)


class CourseFolderListSerializer(serializers.ModelSerializer):
    """Simplified serializer for listing folders"""
    course_details = CourseSerializer(source='course', read_only=True)
    faculty_name = serializers.CharField(source='faculty.user.full_name', read_only=True)
    term_name = serializers.CharField(source='term.session_term', read_only=True)
    department_name = serializers.CharField(source='department.name', read_only=True)
    program_name = serializers.CharField(source='program.title', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    assigned_auditors = serializers.SerializerMethodField()
    
    class Meta:
        model = CourseFolder
        fields = [
            'id', 'course_details', 'faculty_name', 'term_name', 'section',
            'department_name', 'program_name', 'status', 'status_display',
            'is_complete', 'submitted_at', 'created_at', 'updated_at',
            'pdf_generation_status', 'assigned_auditors'
        ]
    
    def get_assigned_auditors(self, obj):
        """Get list of assigned auditor names for folders under audit"""
        if obj.status in ['UNDER_AUDIT', 'AUDIT_COMPLETED']:
            auditors = obj.audit_assignments.select_related('auditor').all()
            return [
                {
                    'id': a.auditor.id,
                    'name': a.auditor.full_name,
                    'cnic': a.auditor.cnic
                } 
                for a in auditors
            ]
        return []


class CourseFolderBasicSerializer(serializers.ModelSerializer):
    """Ultra-lightweight serializer for Title Page and Course Outline - no nested serializers"""
    course_title = serializers.CharField(source='course.title', read_only=True)
    course_code = serializers.CharField(source='course.code', read_only=True)
    instructor_name = serializers.CharField(source='faculty.user.full_name', read_only=True)
    semester = serializers.CharField(source='term.session_term', read_only=True)
    department_name = serializers.CharField(source='department.name', read_only=True)
    program_name = serializers.CharField(source='program.title', read_only=True)
    
    class Meta:
        model = CourseFolder
        fields = [
            'id', 'course_title', 'course_code', 'section', 'instructor_name',
            'semester', 'department_name', 'program_name', 'status', 'outline_content',
            'coordinator_feedback', 'audit_member_feedback', 'coordinator_decision', 'coordinator_remarks',
            'project_report_file', 'course_result_file', 'clo_assessment_file', 'folder_review_report_file'
        ]


class CourseFolderDetailSerializer(serializers.ModelSerializer):
    """Detailed serializer for folder with all related data - optimized with select_related"""
    course_details = CourseSerializer(source='course', read_only=True)
    faculty_details = serializers.SerializerMethodField()
    term_details = TermSerializer(source='term', read_only=True)
    department_details = DepartmentSerializer(source='department', read_only=True)
    program_details = ProgramSerializer(source='program', read_only=True)
    coordinator_reviewed_by_details = UserSerializer(source='coordinator_reviewed_by', read_only=True)
    hod_approved_by_details = UserSerializer(source='hod_approved_by', read_only=True)
    
    components = FolderComponentSerializer(many=True, read_only=True)
    assessments = AssessmentSerializer(many=True, read_only=True)
    log_entries = CourseLogEntrySerializer(many=True, read_only=True)
    audit_assignments = AuditAssignmentSerializer(many=True, read_only=True)
    status_history = FolderStatusHistorySerializer(many=True, read_only=True)
    
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    completeness_status = serializers.SerializerMethodField()
    
    # NEW: Course outline content (stored as JSON)
    outline_content = serializers.JSONField(required=False, allow_null=True)
    
    class Meta:
        model = CourseFolder
        fields = '__all__'
        read_only_fields = (
            'created_at', 'updated_at', 'submitted_at',
            'coordinator_reviewed_at', 'convenor_assigned_at',
            'audit_completed_at', 'hod_approved_at', 'pdf_generated_at'
        )
    
    def get_faculty_details(self, obj):
        from faculty.serializers import FacultySerializer
        return FacultySerializer(obj.faculty).data
    
    def get_completeness_status(self, obj):
        is_complete, message = obj.check_completeness()
        return {
            'is_complete': is_complete,
            'message': message
        }


class CourseFolderCreateSerializer(serializers.ModelSerializer):
    """Serializer for creating new folders"""
    
    class Meta:
        model = CourseFolder
        fields = [
            'course_allocation', 'course', 'faculty', 'term', 'section',
            'department', 'program'
        ]
        extra_kwargs = {
            'faculty': {'required': False}  # Will be auto-set from authenticated user
        }
    
    def validate(self, attrs):
        # Check if folder already exists for this allocation and term
        if CourseFolder.objects.filter(
            course_allocation=attrs['course_allocation'],
            term=attrs['term']
        ).exists():
            raise serializers.ValidationError(
                "A folder already exists for this course allocation and term."
            )
        return attrs


class CourseFolderUpdateSerializer(serializers.ModelSerializer):
    """Serializer for updating folder metadata"""
    
    class Meta:
        model = CourseFolder
        fields = [
            'coordinator_notes', 'completeness_check_notes', 'status'
        ]


class ComponentUploadSerializer(serializers.ModelSerializer):
    """Serializer for uploading folder components"""
    
    class Meta:
        model = FolderComponent
        fields = ['folder', 'component_type', 'title', 'file', 'description', 'order']
    
    def validate_file(self, value):
        # Check file size (20MB = 20 * 1024 * 1024 bytes)
        if value.size > 20 * 1024 * 1024:
            raise serializers.ValidationError("File size must not exceed 20MB.")
        return value


class AssessmentUploadSerializer(serializers.ModelSerializer):
    """Serializer for uploading assessment documents"""
    
    class Meta:
        model = Assessment
        fields = [
            'assessment_type', 'title', 'number', 'description',
            'max_marks', 'weightage', 'question_paper',
            'model_solution', 'sample_scripts'
        ]
    
    def validate(self, attrs):
        # Check file sizes for each uploaded file
        max_size = 20 * 1024 * 1024  # 20MB
        
        for field in ['question_paper', 'model_solution', 'sample_scripts']:
            file = attrs.get(field)
            if file and file.size > max_size:
                raise serializers.ValidationError({
                    field: f"File size must not exceed 20MB."
                })
        
        return attrs
