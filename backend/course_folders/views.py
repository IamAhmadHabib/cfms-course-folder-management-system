from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser
from rest_framework import serializers
from django.utils import timezone
from django.db.models import Q, F
from .models import (
    CourseFolder, FolderComponent, Assessment, CourseLogEntry,
    AuditAssignment, FolderStatusHistory, Notification
)
from .serializers import (
    CourseFolderListSerializer, CourseFolderDetailSerializer,
    CourseFolderCreateSerializer, CourseFolderUpdateSerializer,
    CourseFolderBasicSerializer,
    FolderComponentSerializer, ComponentUploadSerializer,
    AssessmentSerializer, AssessmentUploadSerializer,
    CourseLogEntrySerializer, AuditAssignmentSerializer,
    FolderStatusHistorySerializer, NotificationSerializer
)
from courses.models import CourseAllocation
from users.models import User
from django.core.files.base import ContentFile
import io
from datetime import datetime
from . import pdf_utils

try:
    from PyPDF2 import PdfMerger, PdfReader
except Exception:  # pragma: no cover - environment fallback
    PdfMerger = None
    PdfReader = None

try:
    # Optional: for a nice cover page if installed
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
except Exception:  # pragma: no cover
    A4 = None
    canvas = None


class CourseFolderViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Course Folder CRUD operations and workflow actions
    """
    permission_classes = [IsAuthenticated]

    def _get_coordinator_queryset(self, folder: CourseFolder):
        """Return coordinators mapped to the folder's department/program."""
        program_id = (
            folder.program_id
            or folder.course_allocation.program_id
            or folder.course.program_id
        )

        coordinator_qs = User.objects.filter(
            role='COORDINATOR',
            is_active=True,
            department=folder.department,
        )

        if program_id:
            coordinator_qs = coordinator_qs.filter(program_id=program_id)

        # Treat coordinators without an active faculty profile as unassigned
        coordinator_qs = coordinator_qs.filter(
            faculty_profile__isnull=False,
            faculty_profile__is_active=True,
        )

        # Ensure explicit course assignment exists
        coordinator_qs = coordinator_qs.filter(
            coordinator_assignments__course=folder.course,
            coordinator_assignments__is_active=True,
        )

        if folder.term_id:
            coordinator_qs = coordinator_qs.filter(
                Q(coordinator_assignments__term=folder.term) |
                Q(coordinator_assignments__term__isnull=True)
            )

        return coordinator_qs.distinct()

    def _notify_admins(self, notification_type: str, title: str, message: str, folder: CourseFolder | None = None):
        """Create the same notification for all active admins to keep them informed of faculty actions.

        This central helper avoids duplicating notification creation logic across many endpoints.
        """
        try:
            admins = User.objects.filter(role='ADMIN', is_active=True)
            for admin in admins:
                Notification.objects.create(
                    user=admin,
                    notification_type=notification_type if notification_type in dict(Notification.NOTIFICATION_TYPE_CHOICES) else 'OTHER',
                    title=title,
                    message=message,
                    folder=folder
                )
        except Exception:
            # Non-fatal: do not block main flow if admin notification creation fails
            pass
    
    def get_queryset(self):
        user = self.request.user
        
        # Support context switching for multi-role users
        # If active_role param is provided and user has that role, use it.
        # Otherwise default to primary role.
        requested_role = self.request.query_params.get('active_role')
        if requested_role and (requested_role == user.role or requested_role in (user.roles or [])):
             role = requested_role
        else:
             role = user.role

        if role == 'FACULTY':
            # Faculty sees only their own folders
            qs = CourseFolder.objects.filter(faculty__user=user).select_related(
                'course', 'faculty__user', 'term', 'department', 'program'
            ).prefetch_related('components', 'assessments', 'log_entries')

            # Lightweight filters to speed up specific lookups
            status_param = self.request.query_params.get('status')
            if status_param:
                qs = qs.filter(status=status_param)

            course_allocation_param = self.request.query_params.get('course_allocation')
            if course_allocation_param:
                qs = qs.filter(course_allocation_id=course_allocation_param)

            term_param = self.request.query_params.get('term')
            if term_param:
                qs = qs.filter(term_id=term_param)

            return qs
        
        elif role == 'COORDINATOR':
            # Coordinator sees folders from their program/department
            qs = CourseFolder.objects.filter(
                Q(program=user.program) | Q(department=user.department)
            ).select_related(
                'course', 'faculty__user', 'term', 'department', 'program'
            ).prefetch_related('components', 'assessments', 'log_entries')
            # Apply query param filters (status, program, department, term, course)
            status_param = self.request.query_params.get('status')
            if status_param:
                qs = qs.filter(status=status_param)

            program_param = self.request.query_params.get('program')
            if program_param:
                qs = qs.filter(program_id=program_param)

            department_param = self.request.query_params.get('department')
            if department_param:
                qs = qs.filter(department_id=department_param)

            term_param = self.request.query_params.get('term')
            if term_param:
                qs = qs.filter(term_id=term_param)

            course_param = self.request.query_params.get('course')
            if course_param:
                qs = qs.filter(course_id=course_param)

            # Restrict to only folders explicitly assigned to this coordinator if requested
            assigned_to_me = self.request.query_params.get('assigned_to_me')
            if assigned_to_me in ['1', 'true', 'True', 'yes']:
                # Special case: HODs are automatically coordinators for ALL courses in their department.
                # So if user is HOD, we skip the specific assignment check (since we already filtered by department above).
                if not user.has_role('HOD'):
                    from courses.models import CourseCoordinatorAssignment
                    qs = qs.filter(
                        course__coordinator_assignments__coordinator=user,
                        course__coordinator_assignments__is_active=True,
                    ).filter(
                        Q(course__coordinator_assignments__term=F('term')) |
                        Q(course__coordinator_assignments__term__isnull=True)
                    ).distinct()

            return qs
        
        elif role == 'CONVENER':
            # Convener sees folders from their department by default; can request full scope via scope_all=1
            scope_all = self.request.query_params.get('scope_all') in ['1', 'true', 'True', 'yes']
            base_qs = CourseFolder.objects.all()
            if not scope_all and getattr(user, 'department_id', None):
                base_qs = base_qs.filter(department=user.department)
            qs = base_qs.select_related(
                'course', 'faculty__user', 'term', 'department', 'program'
            )
            status_param = self.request.query_params.get('status')
            if status_param:
                qs = qs.filter(status=status_param)
            term_param = self.request.query_params.get('term')
            if term_param:
                qs = qs.filter(term_id=term_param)
            return qs
        
        elif role in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR']:
            # Audit team sees only assigned folders
            qs = CourseFolder.objects.filter(
                audit_assignments__auditor=user
            ).select_related(
                'course', 'faculty__user', 'term', 'department', 'program'
            ).prefetch_related('audit_assignments')

            # Optional: only pending assignments for me (hide already-submitted ones) - for listing only
            # When retrieving a specific folder or performing actions, don't apply this filter
            assigned_to_me = self.request.query_params.get('assigned_to_me')
            if assigned_to_me in ['1', 'true', 'True', 'yes'] and self.action == 'list':
                qs = qs.filter(
                    audit_assignments__auditor=user,
                    audit_assignments__feedback_submitted=False,
                    status='UNDER_AUDIT',
                )
            else:
                status_param = self.request.query_params.get('status')
                if status_param:
                    qs = qs.filter(status=status_param)
            return qs.distinct()
        
        elif role == 'HOD':
            # HOD sees all folders from their department
            qs = CourseFolder.objects.filter(
                department=user.department
            ).select_related(
                'course', 'faculty__user', 'term', 'department', 'program'
            )
            status_param = self.request.query_params.get('status')
            if status_param:
                qs = qs.filter(status=status_param)
            return qs
        
        elif role == 'ADMIN':
            # Admin sees all folders
            qs = CourseFolder.objects.all().select_related(
                'course', 'faculty__user', 'term', 'department', 'program'
            )
            # Generic filters for admin
            for key, field in (
                ('status', 'status'),
                ('program', 'program_id'),
                ('department', 'department_id'),
                ('term', 'term_id'),
                ('course', 'course_id'),
            ):
                val = self.request.query_params.get(key)
                if val:
                    qs = qs.filter(**{field: val})
            return qs
        
        return CourseFolder.objects.none()
    
    def get_serializer_class(self):
        if self.action == 'list':
            return CourseFolderListSerializer
        elif self.action == 'create':
            return CourseFolderCreateSerializer
        elif self.action in ['update', 'partial_update']:
            return CourseFolderUpdateSerializer
        return CourseFolderDetailSerializer
    
    def retrieve(self, request, *args, **kwargs):
        """Optimized retrieve with select_related to reduce queries"""
        queryset = self.get_queryset().select_related(
            'course', 'course__department', 'course__program',
            'faculty', 'faculty__user', 'faculty__department', 'faculty__program',
            'term', 'department', 'program',
            'coordinator_reviewed_by', 'hod_reviewed_by'
        ).prefetch_related(
            'components', 'assessments', 'log_entries',
            'audit_assignments__auditor', 'status_history__changed_by'
        )
        try:
            instance = queryset.get(pk=kwargs['pk'])
        except CourseFolder.DoesNotExist:
            return Response(
                {'error': 'Course folder not found or you do not have permission to access it'},
                status=status.HTTP_404_NOT_FOUND
            )
        serializer = self.get_serializer(instance)
        return Response(serializer.data)
    
    def perform_create(self, serializer):
        # Auto-set faculty from authenticated user
        user = self.request.user
        if not hasattr(user, 'faculty_profile'):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({
                'error': 'User does not have a faculty profile. Please contact admin to create a faculty record for your account.'
            })
        
        serializer.validated_data['faculty'] = user.faculty_profile
        
        # Ensure program is set from course_allocation if not provided
        course_allocation = serializer.validated_data.get('course_allocation')
        if course_allocation and not serializer.validated_data.get('program'):
            if course_allocation.program:
                serializer.validated_data['program'] = course_allocation.program
        
        folder = serializer.save()
        # Create status history entry
        FolderStatusHistory.objects.create(
            folder=folder,
            status='DRAFT',
            changed_by=self.request.user,
            notes='Folder created'
        )
        # Notify admins when a faculty creates a folder so they have oversight
        try:
            if getattr(self.request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'OTHER',
                    'New Course Folder Created',
                    f"Faculty {folder.faculty.user.full_name} created a new course folder for {folder.course.code} - {folder.section}",
                    folder
                )
        except Exception:
            pass
    
    @action(detail=False, methods=['get'])
    def my_folders(self, request):
        """Get current faculty member's folders"""
        user = request.user
        
        if not hasattr(user, 'faculty_profile'):
            return Response(
                {'error': 'User is not a faculty member'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        folders = CourseFolder.objects.filter(
            faculty=user.faculty_profile
        ).select_related('course', 'term', 'department', 'program')
        
        # Filter by status if provided
        folder_status = request.query_params.get('status')
        if folder_status:
            folders = folders.filter(status=folder_status)
        
        serializer = CourseFolderListSerializer(folders, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'], url_path='basic')
    def get_basic(self, request, pk=None):
        """Get basic folder info for Title Page and Course Outline - ultra fast, no nested serializers"""
        # Optimize query with select_related to avoid N+1 queries
        folder = CourseFolder.objects.select_related(
            'course', 'faculty__user', 'term', 'department', 'program'
        ).only(
            'id', 'section', 'status', 'outline_content',
            'coordinator_feedback', 'coordinator_decision', 'coordinator_remarks',
            'course__title', 'course__code',
            'faculty__user__full_name',
            'term__session_term',
            'department__name',
            'program__title'
        ).get(pk=pk)
        serializer = CourseFolderBasicSerializer(folder)
        response = Response(serializer.data)
        # Add cache headers for 5 seconds
        response['Cache-Control'] = 'public, max-age=5'
        return response
    
    @action(detail=True, methods=['patch', 'put'], url_path='save-outline')
    def save_outline(self, request, pk=None):
        """Save course outline content with server-side merge and snapshot.

        Behaviors:
        - Creates a snapshot before applying changes (for recovery).
        - If request contains 'section', only that top-level key is updated.
        - Otherwise, performs a deep merge (dicts are merged; lists/strings/numbers replaced).
        """
        folder = self.get_object()

        # Validate user can edit this folder
        user = request.user
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response(
                {'error': 'You can only edit your own folders'},
                status=status.HTTP_403_FORBIDDEN
            )

        payload = request.data.get('outline_content')
        if payload is None:
            return Response({'error': 'outline_content payload is required'}, status=status.HTTP_400_BAD_REQUEST)

        # Create a snapshot before update to prevent accidental total loss
        try:
            from .models import OutlineContentSnapshot
            OutlineContentSnapshot.objects.create(
                folder=folder,
                data=folder.outline_content or {},
                created_by=getattr(request, 'user', None)
            )
        except Exception:
            # Non-blocking if snapshotting fails
            pass

        def deep_merge(a, b):
            """Recursively merge dict b into dict a. Lists and scalars are replaced."""
            if not isinstance(a, dict) or not isinstance(b, dict):
                return b
            result = dict(a)
            for k, v in b.items():
                if k in result and isinstance(result[k], dict) and isinstance(v, dict):
                    result[k] = deep_merge(result[k], v)
                else:
                    # Replace for lists/scalars
                    result[k] = v
            return result

        current = folder.outline_content or {}
        incoming = payload if isinstance(payload, dict) else {}
        section = request.data.get('section')
        allowed_sections = {
            'courseDescription', 'creditHours', 'textbooks', 'objectives', 'learningOutcomes',
            'courseLogEntries', 'courseLogs', 'assignments', 'quizzes',
            # Midterm/Final variants used by the UI
            'midterm', 'midTerm', 'midtermPaper', 'midtermSolution', 'midtermRecords',
            'final', 'finalExam', 'finalPaper', 'finalSolution', 'finalRecords',
            'projectReport', 'courseResult', 'assignmentRecords', 'quizRecords'
        }

        if section:
            # Update just the targeted section; accept either wrapped or direct value
            value = incoming.get(section) if isinstance(incoming, dict) else None
            if value is None:
                value = incoming  # assume direct payload is the section value
            
            # DEBUG LOGGING
            if section in ['midtermRecords', 'finalRecords']:
                 print(f"DEBUG: update_outline for {section}. Payload keys: {value.keys() if isinstance(value, dict) else 'Not a dict'}")
                 if isinstance(value, dict):
                     for k, v in value.items():
                         if isinstance(v, dict):
                             has_file_data = 'fileData' in v
                             data_len = len(v.get('fileData', '')) if has_file_data else 0
                             print(f"DEBUG: Record {k} has fileData: {has_file_data}, Length: {data_len}")

            if section not in allowed_sections:
                # still allow arbitrary keys but keep it scoped to a single top-level key
                current[section] = value
            else:
                current[section] = value
            folder.outline_content = current
        else:
            # Merge whole document defensively
            # DEBUG LOGGING
            print(f"DEBUG: update_outline full merge. Incoming keys: {incoming.keys()}")
            if 'midtermRecords' in incoming:
                recs = incoming['midtermRecords']
                if isinstance(recs, dict):
                     for k, v in recs.items():
                         if isinstance(v, dict):
                             has_file_data = 'fileData' in v
                             data_len = len(v.get('fileData', '')) if has_file_data else 0
                             print(f"DEBUG: Full merge Midterm Record {k} has fileData: {has_file_data}, Length: {data_len}")
            
            folder.outline_content = deep_merge(current, incoming)

        folder.save(update_fields=['outline_content', 'updated_at'])

        return Response({
            'message': 'Course outline saved successfully',
            'outline_content': folder.outline_content
        })
    
    @action(detail=False, methods=['get'])
    def my_course_allocations(self, request):
        """Get faculty's course allocations for folder creation"""
        user = request.user
        
        if not hasattr(user, 'faculty_profile'):
            return Response(
                {'error': 'User is not a faculty member'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Get allocations with terms
        allocations = CourseAllocation.objects.filter(
            faculty=user.faculty_profile,
            term__isnull=False,
            is_active=True
        ).select_related('course', 'term', 'department', 'program')
        
        # Check if folder already exists for each allocation
        result = []
        for alloc in allocations:
            folder_exists = CourseFolder.objects.filter(
                course_allocation=alloc,
                term=alloc.term
            ).exists()
            
            folder = None
            if folder_exists:
                folder_obj = CourseFolder.objects.filter(
                    course_allocation=alloc,
                    term=alloc.term
                ).first()
                folder = {'id': folder_obj.id, 'status': folder_obj.status} if folder_obj else None
            
            result.append({
                'allocation_id': alloc.id,
                'course_code': alloc.course.code,
                'course_title': alloc.course.title,
                'section': alloc.section,
                'term': alloc.term.session_term if alloc.term else 'No Term',
                'term_id': alloc.term.id if alloc.term else None,
                'department': alloc.department.name,
                'department_id': alloc.department.id,
                'program': alloc.program.title if alloc.program else 'N/A',
                'program_id': alloc.program.id if alloc.program else None,
                'course_id': alloc.course.id,
                'folder_exists': folder_exists,
                'folder': folder
            })
        
        return Response(result)

    @action(detail=False, methods=['get'])
    def my_audit_reports(self, request):
        """Return the current auditor's submitted audit assignments with folder + decision info.

        Optional query params:
          submitted: if '0' returns all assignments (default only submitted)
          decision: filter by decision ('APPROVED' / 'REJECTED' / 'PENDING')
          status: filter folders by current folder.status (e.g. AUDIT_COMPLETED, SUBMITTED_TO_HOD)
        """
        user = request.user
        # Check if user has any audit role (primary or in roles array)
        has_audit_role = any(user.has_role(r) for r in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR'])
        if not has_audit_role:
            return Response({'error': 'Not permitted'}, status=status.HTTP_403_FORBIDDEN)

        submitted_param = request.query_params.get('submitted')
        decision_param = request.query_params.get('decision')
        status_param = request.query_params.get('status')

        assignments = AuditAssignment.objects.filter(auditor=user).select_related(
            'folder', 'folder__course', 'folder__term', 'folder__faculty__user'
        )

        # Default: only submitted assignments unless submitted=0 provided
        if submitted_param not in ['0', 'false', 'False']:
            assignments = assignments.filter(feedback_submitted=True)

        if decision_param:
            decision_upper = decision_param.upper()
            if decision_upper in ['APPROVED', 'REJECTED', 'PENDING']:
                assignments = assignments.filter(decision=decision_upper)

        if status_param:
            assignments = assignments.filter(folder__status=status_param)

        data = []
        for a in assignments.order_by('-feedback_submitted_at'):
            f = a.folder
            data.append({
                'assignment_id': a.id,
                'folder_id': f.id,
                'course': {
                    'code': f.course.code,
                    'title': f.course.title,
                },
                'section': f.section,
                'term': f.term.session_term,
                'faculty': f.faculty.user.full_name,
                'folder_status': f.status,
                'submitted': a.feedback_submitted,
                'submitted_at': a.feedback_submitted_at,
                'decision': a.decision,
                'remarks': a.remarks,
                'ratings': a.ratings or {},
                'file_url': request.build_absolute_uri(a.feedback_file.url) if a.feedback_file else None,
            })

        return Response(data)
    
    @action(detail=True, methods=['post'])
    def submit(self, request, pk=None):
        """Submit folder for review (Faculty → Coordinator)"""
        folder = self.get_object()
        
        # Check if user owns this folder
        if folder.faculty.user != request.user:
            return Response(
                {'error': 'You do not have permission to submit this folder'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if folder is in DRAFT or REJECTED status
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response(
                {'error': f'Cannot submit folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Ensure course coordinator exists before submission
        coordinator_qs = self._get_coordinator_queryset(folder)

        if not coordinator_qs.exists():
            return Response(
                {
                    'error': 'Course coordinator not assigned',
                    'details': 'No active coordinator is mapped to this course/program. Please contact your department before submitting the folder.'
                },
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Check completeness. Allow a lightweight alternate path using outline_content if skip_validation=1 provided.
        skip_validation = request.data.get('skip_validation') in ['1', 'true', 'True', True]
        is_complete, message = folder.check_completeness()
        if not is_complete and not skip_validation:
            # Attempt a relaxed completeness evaluation using outline_content JSON (transitional support)
            relaxed_ok = False
            relaxed_details = []
            outline = folder.outline_content or {}
            try:
                course_logs = outline.get('courseLogEntries') or outline.get('courseLogs') or []
                assignments = outline.get('assignments') or []
                quizzes = outline.get('quizzes') or []
                # Accept multiple schema variants used in the frontend for midterm/final
                midterm = (
                    outline.get('midterm')
                    or outline.get('midTerm')
                    or outline.get('midtermPaper')
                    or outline.get('midtermSolution')
                    or outline.get('midtermRecords')
                )
                final_exam = (
                    outline.get('final')
                    or outline.get('finalExam')
                    or outline.get('finalPaper')
                    or outline.get('finalSolution')
                    or outline.get('finalRecords')
                )
                # Basic relaxed criteria
                if len(course_logs) >= 2:
                    relaxed_details.append(f"Course logs present ({len(course_logs)})")
                else:
                    relaxed_details.append("Insufficient course logs (need >=2)")
                if len(assignments) >= 2:
                    relaxed_details.append(f"Assignments present ({len(assignments)})")
                else:
                    relaxed_details.append("Insufficient assignments (need >=2)")
                if len(quizzes) >= 2:
                    relaxed_details.append(f"Quizzes present ({len(quizzes)})")
                else:
                    relaxed_details.append("Insufficient quizzes (need >=2)")
                if midterm:
                    relaxed_details.append("Midterm present (JSON)")
                else:
                    relaxed_details.append("Midterm missing")
                if final_exam:
                    relaxed_details.append("Final exam present (JSON)")
                else:
                    relaxed_details.append("Final exam missing")
                # Decide relaxed_ok
                relaxed_ok = (
                    len(course_logs) >= 2 and len(assignments) >= 2 and len(quizzes) >= 2 and midterm and final_exam
                )
            except Exception:
                relaxed_ok = False
            if not relaxed_ok:
                return Response(
                    {
                        'error': 'Folder is incomplete',
                        'details': message,
                        'relaxed_check': relaxed_details,
                        'hint': 'Upload required components or pass skip_validation=1 to force submit (not recommended).'
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )
            # Proceed with submission under relaxed path; mark is_complete False but allow workflow
            message = 'Submitted under relaxed completeness rules (outline_content only).'
        
        # Update folder status
        folder.status = 'SUBMITTED'
        folder.submitted_at = timezone.now()
        folder.is_complete = is_complete  # retain True only if strict completeness satisfied
        folder.save()
        
        # Create status history
        FolderStatusHistory.objects.create(
            folder=folder,
            status='SUBMITTED',
            changed_by=request.user,
            notes='Folder submitted to Coordinator for review'
        )
        
        # Notify coordinator (reuse coordinator queryset to pick primary contact)
        coordinator = coordinator_qs.order_by('id').first()
        
        if coordinator:
            Notification.objects.create(
                user=coordinator,
                notification_type='FOLDER_SUBMITTED',
                title='New Course Folder Submitted',
                message=f'Faculty {folder.faculty.user.full_name} has submitted a course folder for {folder.course.code} - {folder.section}',
                folder=folder
            )
        # also notify all active admins about the faculty submission
        try:
            if getattr(request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'FOLDER_SUBMITTED',
                    'Folder Submitted',
                    f'Faculty {folder.faculty.user.full_name} submitted {folder.course.code} - {folder.section} for review',
                    folder
                )
        except Exception:
            pass
        
        serializer = CourseFolderDetailSerializer(folder)
        return Response({
            'message': message,
            'folder': serializer.data,
            'strict_complete': is_complete
        })
    
    @action(detail=True, methods=['post'])
    def coordinator_review(self, request, pk=None):
        """Coordinator reviews and approves/rejects folder"""
        folder = self.get_object()
        
        # Check if user is coordinator
        # Check if user is coordinator (primary or secondary role)
        if not request.user.has_role('COORDINATOR'):
            return Response(
                {'error': 'Only coordinators can review folders'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if folder is in correct status
        if folder.status != 'SUBMITTED':
            return Response(
                {'error': f'Cannot review folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        action = request.data.get('action')  # 'approve' or 'reject'
        notes = request.data.get('notes', '')
        
        if action == 'approve':
            folder.status = 'APPROVED_COORDINATOR'
            folder.coordinator_reviewed_at = timezone.now()
            folder.coordinator_reviewed_by = request.user
            folder.coordinator_notes = notes
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='APPROVED_COORDINATOR',
                changed_by=request.user,
                notes=f'Approved by Coordinator: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='FOLDER_APPROVED',
                title='Course Folder Approved by Coordinator',
                message=f'Your course folder for {folder.course.code} - {folder.section} has been approved by the Course Coordinator.',
                folder=folder
            )
            
            # Notify convener
            convener = User.objects.filter(
                role='CONVENER',
                department=folder.department
            ).first()
            
            if convener:
                Notification.objects.create(
                    user=convener,
                    notification_type='FOLDER_APPROVED',
                    title='Course Folder Approved - Awaiting Audit Assignment',
                    message=f'Course folder for {folder.course.code} - {folder.section} has been approved by coordinator. Please assign audit team.',
                    folder=folder
                )
            
            return Response({
                'message': 'Folder approved successfully',
                'folder': CourseFolderDetailSerializer(folder).data
            })
        
        elif action == 'reject':
            if not notes:
                return Response(
                    {'error': 'Remarks are required when rejecting a folder'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            folder.status = 'REJECTED_COORDINATOR'
            folder.coordinator_reviewed_at = timezone.now()
            folder.coordinator_reviewed_by = request.user
            folder.coordinator_notes = notes
            
            # Clear audit assignments as the folder is being returned for correction
            folder.audit_assignments.all().delete()
            
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='REJECTED_COORDINATOR',
                changed_by=request.user,
                notes=f'Rejected by Coordinator: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='FOLDER_RETURNED',
                title='Course Folder Rejected by Coordinator',
                message=f'Your course folder for {folder.course.code} - {folder.section} was rejected by the Course Coordinator. Please check the remarks and resubmit.',
                folder=folder
            )
            
            return Response({
                'message': 'Folder rejected and returned to faculty',
                'folder': CourseFolderDetailSerializer(folder).data
            })
        
        return Response(
            {'error': 'Invalid action. Use "approve" or "reject"'},
            status=status.HTTP_400_BAD_REQUEST
        )

    @action(detail=True, methods=['post'])
    def coordinator_feedback(self, request, pk=None):
        """Save per-section feedback notes from coordinator during review.

        Expected payload: { "section": "COURSE_OUTLINE" | "COURSE_LOG" | "ATTENDANCE" | "ASSIGNMENTS" | "QUIZZES" | "MIDTERM" | "FINAL", "notes": "..." }
        """
        folder = self.get_object()

        if not request.user.has_role('COORDINATOR'):
            return Response({'error': 'Only coordinators can add feedback'}, status=status.HTTP_403_FORBIDDEN)

        # Typically allowed when folder is submitted to coordinator
        if folder.status not in ['SUBMITTED', 'APPROVED_COORDINATOR', 'REJECTED_COORDINATOR']:
            return Response({'error': f'Cannot add feedback on folder with status {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)

        section = request.data.get('section')
        notes = request.data.get('notes', '')
        if not section:
            return Response({'error': 'section is required'}, status=status.HTTP_400_BAD_REQUEST)

        valid_sections = {
            'TITLE_PAGE', 'COURSE_OUTLINE', 'COURSE_LOG', 'ATTENDANCE',
            'ASSIGNMENTS', 'QUIZZES', 'MIDTERM', 'FINAL', 'COURSE_RESULT', 'PROJECT_REPORT', 'FOLDER_REVIEW_REPORT'
        }
        # Accept arbitrary keys but normalize common aliases
        alias_map = {
            'TITLE': 'TITLE_PAGE',
            'OUTLINE': 'COURSE_OUTLINE',
            'LOG': 'COURSE_LOG',
            'RESULT': 'COURSE_RESULT',
            'PROJECT': 'PROJECT_REPORT',
        }
        key = str(section).strip().upper()
        key = alias_map.get(key, key)

        feedback = folder.coordinator_feedback or {}
        feedback[key] = (notes or '').strip()
        folder.coordinator_feedback = feedback
        folder.save(update_fields=['coordinator_feedback', 'updated_at'])

        return Response({'message': 'Feedback saved', 'coordinator_feedback': folder.coordinator_feedback})
    
    @action(detail=True, methods=['post'])
    def audit_member_feedback(self, request, pk=None):
        """Save per-section feedback notes from audit member during review.
        
        Expected payload: { "section": "COURSE_OUTLINE" | "COURSE_LOG" | "ATTENDANCE" | "ASSIGNMENTS" | "QUIZZES" | "MIDTERM" | "FINAL", "notes": "..." }
        """
        # Use direct lookup instead of get_object() to bypass role-based queryset filtering
        try:
            folder = CourseFolder.objects.get(pk=pk)
        except CourseFolder.DoesNotExist:
            return Response({'error': 'Course folder not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Check if user has any audit role (primary or in roles array)
        has_audit_role = any(request.user.has_role(r) for r in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR'])
        if not has_audit_role:
            return Response({'error': 'Only audit members can add feedback'}, status=status.HTTP_403_FORBIDDEN)
        
        # Verify the user is assigned to this folder
        if not AuditAssignment.objects.filter(folder=folder, auditor=request.user).exists():
            return Response({'error': 'You are not assigned to audit this folder'}, status=status.HTTP_403_FORBIDDEN)
        
        # Typically allowed when folder is under audit or audit completed
        if folder.status not in ['UNDER_AUDIT', 'AUDIT_COMPLETED', 'SUBMITTED_TO_HOD']:
            return Response({'error': f'Cannot add feedback on folder with status {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        section = request.data.get('section')
        notes = request.data.get('notes', '')
        if not section:
            return Response({'error': 'section is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        valid_sections = {
            'TITLE_PAGE', 'COURSE_OUTLINE', 'COURSE_LOG', 'ATTENDANCE', 'LECTURE_NOTES',
            'ASSIGNMENTS', 'QUIZZES', 'MIDTERM', 'FINAL', 'COURSE_RESULT', 'PROJECT_REPORT', 'CLO_ASSESSMENT', 'COURSE_REVIEW_REPORT', 'FOLDER_REVIEW_REPORT'
        }
        # Accept arbitrary keys but normalize common aliases
        alias_map = {
            'TITLE': 'TITLE_PAGE',
            'OUTLINE': 'COURSE_OUTLINE',
            'LOG': 'COURSE_LOG',
            'RESULT': 'COURSE_RESULT',
            'PROJECT': 'PROJECT_REPORT',
            'CLO': 'CLO_ASSESSMENT',
        }
        key = str(section).strip().upper()
        key = alias_map.get(key, key)
        
        feedback = folder.audit_member_feedback or {}
        feedback[key] = (notes or '').strip()
        folder.audit_member_feedback = feedback
        folder.save(update_fields=['audit_member_feedback', 'updated_at'])
        
        return Response({'message': 'Feedback saved', 'audit_member_feedback': folder.audit_member_feedback})
    
    @action(detail=True, methods=['post'])
    def assign_audit(self, request, pk=None):
        """Convener assigns audit team members"""
        folder = self.get_object()
        
        # Check if user is convener
        if request.user.role != 'CONVENER':
            return Response(
                {'error': 'Only conveners can assign audit team'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if folder is approved by coordinator
        if folder.status != 'APPROVED_COORDINATOR':
            return Response(
                {'error': f'Cannot assign audit for folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Extract selected auditors
        auditor_ids = request.data.get('auditor_ids', [])
        if not auditor_ids:
            return Response(
                {'error': 'At least one auditor must be selected'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Verify auditors exist and have correct role (primary or in roles array)
        from django.db.models import Q
        audit_roles = ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR']
        auditors = User.objects.filter(
            Q(id__in=auditor_ids) & (
                Q(role__in=audit_roles) |
                Q(roles__contains='AUDIT_TEAM') |
                Q(roles__contains='AUDIT_MEMBER') |
                Q(roles__contains='EVALUATOR')
            )
        )
        if auditors.count() != len(auditor_ids):
            return Response(
                {'error': 'One or more selected auditors are invalid'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create audit assignments
        for auditor in auditors:
            AuditAssignment.objects.get_or_create(
                folder=folder,
                auditor=auditor,
                defaults={'assigned_by': request.user}
            )
            
            # Notify auditor
            Notification.objects.create(
                user=auditor,
                notification_type='AUDIT_ASSIGNED',
                title='Audit Assignment',
                message=f'You have been assigned to audit course folder: {folder.course.code} - {folder.section}',
                folder=folder
            )
        
        # Update folder status
        folder.status = 'UNDER_AUDIT'
        folder.convener_assigned_at = timezone.now()
        folder.convener_assigned_by = request.user
        folder.save()
        
        # Create status history
        FolderStatusHistory.objects.create(
            folder=folder,
            status='UNDER_AUDIT',
            changed_by=request.user,
            notes=f'Assigned to {auditors.count()} audit team member(s)'
        )
        
        return Response({
            'message': f'Audit team assigned successfully ({auditors.count()} members)',
            'folder': CourseFolderDetailSerializer(folder).data
        })

    @action(detail=True, methods=['post'])
    def unassign_audit(self, request, pk=None):
        """Convener unassigns audit team (reverts to APPROVED_COORDINATOR)"""
        folder = self.get_object()
        
        # Check if user is convener
        if request.user.role != 'CONVENER':
            return Response(
                {'error': 'Only conveners can unassign audit team'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if folder is under audit
        if folder.status != 'UNDER_AUDIT':
            return Response(
                {'error': f'Cannot unassign audit for folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
            
        # Remove assignments
        assignments = folder.audit_assignments.all()
        count = assignments.count()
        assignments.delete()
        
        # Update folder status
        folder.status = 'APPROVED_COORDINATOR'
        folder.convener_assigned_at = None
        folder.convener_assigned_by = None
        folder.save()
        
        # Create status history
        FolderStatusHistory.objects.create(
            folder=folder,
            status='APPROVED_COORDINATOR',
            changed_by=request.user,
            notes=f'Audit team unassigned (was {count} members)'
        )
        
        return Response({
            'message': 'Audit team unassigned successfully',
            'folder': CourseFolderDetailSerializer(folder).data
        })
    
    @action(detail=True, methods=['post'])
    def submit_audit_report(self, request, pk=None):
        """Audit team member submits report"""
        # Use direct lookup instead of get_object() to bypass role-based queryset filtering
        try:
            folder = CourseFolder.objects.get(pk=pk)
        except CourseFolder.DoesNotExist:
            return Response({'error': 'Course folder not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Check if user is audit team member assigned to this folder (check both primary role and roles array)
        has_audit_role = any(request.user.has_role(r) for r in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR'])
        if not has_audit_role:
            return Response(
                {'error': 'Only audit team members can submit reports'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        try:
            assignment = AuditAssignment.objects.get(folder=folder, auditor=request.user)
        except AuditAssignment.DoesNotExist:
            return Response(
                {'error': 'You are not assigned to audit this folder'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if folder is under audit
        if folder.status != 'UNDER_AUDIT':
            return Response(
                {'error': f'Cannot submit audit for folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Ensure mandatory overall feedback exists
        overall_feedback = request.data.get('overall_feedback') or request.data.get('remarks') or ''
        if not overall_feedback:
            return Response({'error': 'Overall feedback is required'}, status=status.HTTP_400_BAD_REQUEST)

        remarks = overall_feedback
        # Optional: decision approve/reject and per-category ratings (JSON string or object)
        decision_val = request.data.get('decision')
        ratings_payload = request.data.get('ratings')
        # Ratings may include per-category and optional per-category comments
        ratings = {}
        if ratings_payload:
            try:
                import json
                ratings = ratings_payload if isinstance(ratings_payload, dict) else json.loads(ratings_payload)
            except Exception:
                ratings = {}
        feedback_file = request.FILES.get('feedback_file')
        
        # Update assignment
        assignment.feedback_submitted = True
        assignment.feedback_submitted_at = timezone.now()
        assignment.remarks = remarks
        if decision_val in ['approve', 'APPROVED', 'approved', 'Accept', 'ACCEPT']:
            assignment.decision = 'APPROVED'
        elif decision_val in ['reject', 'REJECTED', 'rejected', 'Decline', 'DECLINE']:
            assignment.decision = 'REJECTED'
        if ratings:
            assignment.ratings = ratings
        if feedback_file:
            assignment.feedback_file = feedback_file
        assignment.save()

        # Auto-generate a single-auditor PDF if none uploaded, including ratings and remarks
        if not feedback_file:
            try:
                pdf_bytes = self._build_single_auditor_pdf(folder, assignment, ratings, remarks)
                if pdf_bytes:
                    ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                    filename = f"audit_{folder.id}_{request.user.id}_{ts}.pdf"
                    assignment.feedback_file.save(filename, ContentFile(pdf_bytes), save=True)
            except Exception:
                pass
        
        # Early route to Convener on any single REJECTED decision (don't wait for all auditors)
        if assignment.decision == 'REJECTED':
            folder.audit_completed_at = timezone.now()
            # Ensure we do not accidentally overwrite a later forwarding status
            if folder.status != 'AUDIT_COMPLETED':
                folder.status = 'AUDIT_COMPLETED'
            folder.save(update_fields=['audit_completed_at', 'status'])
            convener = User.objects.filter(role='CONVENER', department=folder.department).first()
            if convener:
                Notification.objects.create(
                    user=convener,
                    notification_type='FOLDER_RETURNED',
                    title='Audit Rejected by Auditor',
                    message=f'An auditor rejected {folder.course.code} - {folder.section}. Please review and take action.',
                    folder=folder
                )
            FolderStatusHistory.objects.create(
                folder=folder,
                status='AUDIT_COMPLETED',
                changed_by=request.user,
                notes='Audit marked completed due to rejection by an auditor'
            )
            # Early termination of audit cycle: a single rejection sends folder to convener.
            total_auditors = folder.audit_assignments.count()
            submitted_auditors = folder.audit_assignments.filter(feedback_submitted=True).count()
            return Response({
                'message': 'Audit report submitted and routed to Convener due to rejection',
                'submitted': submitted_auditors,
                'total': total_auditors,
                'status': folder.status,
                'file_url': request.build_absolute_uri(assignment.feedback_file.url) if assignment.feedback_file else None
            })

        # Check if all auditors have submitted (if no early rejection path already handled, this may forward to HOD)
        total_auditors = folder.audit_assignments.count()
        submitted_auditors = folder.audit_assignments.filter(feedback_submitted=True).count()
        
        # Only when ALL auditors have submitted AND none rejected do we auto-forward to HOD.
        if total_auditors > 0 and submitted_auditors == total_auditors:
            # All auditors have submitted - mark audit as complete
            folder.audit_completed_at = timezone.now()

            # Decide routing: if any REJECTED -> notify Convener; else forward to HOD automatically
            summary = self._compute_audit_summary(folder)
            any_rejected = summary.get('decisions', {}).get('REJECTED', 0) > 0
            if any_rejected:
                # Stay at AUDIT_COMPLETED for convener to review
                if folder.status != 'AUDIT_COMPLETED':
                    folder.status = 'AUDIT_COMPLETED'
                    folder.save(update_fields=['audit_completed_at', 'status'])
                convener = User.objects.filter(role='CONVENER', department=folder.department).first()
                if convener and not Notification.objects.filter(user=convener, folder=folder, notification_type='FOLDER_RETURNED').exists():
                    Notification.objects.create(
                        user=convener,
                        notification_type='FOLDER_RETURNED',
                        title='Audit Completed with Rejections',
                        message=f'Audit for {folder.course.code} - {folder.section} contains rejections. Please review and take action.',
                        folder=folder
                    )
            else:
                # No rejections: mark AUDIT_COMPLETED (convener must manually forward)
                if folder.status != 'AUDIT_COMPLETED':
                    folder.status = 'AUDIT_COMPLETED'
                folder.save(update_fields=['audit_completed_at', 'status'])
                # Notify convener it's ready (approval path)
                convener = User.objects.filter(role='CONVENER', department=folder.department).first()
                if convener and not Notification.objects.filter(user=convener, folder=folder, notification_type='FOLDER_APPROVED').exists():
                    Notification.objects.create(
                        user=convener,
                        notification_type='FOLDER_APPROVED',
                        title='Audit Completed - Ready for Review',
                        message=f'Audit for {folder.course.code} - {folder.section} has completed with no rejections. Please review and forward to HOD if satisfied.',
                        folder=folder
                    )
            
            # Create status history (only once per completion path)
            FolderStatusHistory.objects.create(
                folder=folder,
                status=folder.status,
                changed_by=request.user,
                notes='Audit cycle completed and routed accordingly'
            )
            
            # (Removed duplicate convener notification; convener already notified in rejection branch or HOD forwarding path.)
        
        return Response({
            'message': 'Audit report submitted successfully (awaiting convener review)',
            'submitted': submitted_auditors,
            'total': total_auditors,
            'file_url': request.build_absolute_uri(assignment.feedback_file.url) if assignment.feedback_file else None
        })
    
    @action(detail=True, methods=['post'])
    def convener_review(self, request, pk=None):
        """Convener reviews audit and forwards to HOD or rejects"""
        folder = self.get_object()
        
        # Check if user is convener
        if request.user.role != 'CONVENER':
            return Response(
                {'error': 'Only conveners can review audit reports'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if audit is completed
        if folder.status != 'AUDIT_COMPLETED':
            return Response(
                {'error': f'Cannot review folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        action = request.data.get('action')  # 'forward_to_hod' or 'reject'
        notes = request.data.get('notes', '')
        
        if action == 'forward_to_hod':
            folder.status = 'SUBMITTED_TO_HOD'
            folder.convener_notes = notes
            # Ensure consolidated PDF exists
            if not folder.consolidated_pdf:
                try:
                    # build cover and merge existing auditor PDFs
                    summary = self._compute_audit_summary(folder)
                    pdf_bytes_list = []
                    cover = self._build_cover_pdf_bytes(folder, summary)
                    if cover:
                        pdf_bytes_list.append(cover)
                    for a in folder.audit_assignments.all():
                        if a.feedback_file and hasattr(a.feedback_file, 'open'):
                            with a.feedback_file.open('rb') as f:
                                pdf_bytes_list.append(f.read())
                    if pdf_bytes_list and PdfMerger:
                        merged_bytes = self._merge_pdfs(pdf_bytes_list)
                        if merged_bytes:
                            ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                            filename = f"consolidated_{folder.id}_{ts}.pdf"
                            folder.consolidated_pdf.save(filename, ContentFile(merged_bytes), save=False)
                            folder.pdf_generated_at = timezone.now()
                            folder.pdf_generation_status = 'COMPLETED'
                except Exception:
                    # Non-blocking if generation fails
                    folder.pdf_generation_status = 'FAILED'
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='SUBMITTED_TO_HOD',
                changed_by=request.user,
                notes=f'Forwarded to HOD: {notes}'
            )
            
            # Notify HOD
            hod = User.objects.filter(
                role='HOD',
                department=folder.department
            ).first()
            
            if hod:
                Notification.objects.create(
                    user=hod,
                    notification_type='FOLDER_SUBMITTED',
                    title='Course Folder Awaiting Final Approval',
                    message=f'Course folder for {folder.course.code} - {folder.section} has passed audit review and is awaiting your final decision.',
                    folder=folder
                )
            
            return Response({
                'message': 'Folder forwarded to HOD for final approval',
                'folder': CourseFolderDetailSerializer(folder).data
            })
        
        elif action == 'reject':
            if not notes:
                return Response(
                    {'error': 'Remarks are required when rejecting a folder'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            folder.status = 'REJECTED_BY_CONVENER'
            folder.convener_notes = notes
            
            # Clear audit assignments as the folder is being returned for correction
            folder.audit_assignments.all().delete()
            
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='REJECTED_BY_CONVENER',
                changed_by=request.user,
                notes=f'Rejected by Convener: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='FOLDER_RETURNED',
                title='Course Folder Rejected After Audit',
                message=f'Your course folder for {folder.course.code} - {folder.section} was rejected after audit review. Please update it and resubmit.',
                folder=folder
            )
            
            return Response({
                'message': 'Folder rejected and returned to faculty',
                'folder': CourseFolderDetailSerializer(folder).data
            })
        
        return Response(
            {'error': 'Invalid action. Use "forward_to_hod" or "reject"'},
            status=status.HTTP_400_BAD_REQUEST
        )
    
    @action(detail=True, methods=['post'])
    def hod_final_decision(self, request, pk=None):
        """HOD makes final decision on folder"""
        folder = self.get_object()
        
        # Check if user is HOD
        if request.user.role != 'HOD':
            return Response(
                {'error': 'Only HOD can make final approval decision'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if folder is submitted to HOD
        if folder.status != 'SUBMITTED_TO_HOD':
            return Response(
                {'error': f'Cannot review folder with status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        decision = request.data.get('decision')  # 'approve' or 'reject'
        notes = request.data.get('notes', '')
        
        if decision == 'approve':
            folder.status = 'APPROVED_BY_HOD'
            folder.hod_reviewed_at = timezone.now()
            folder.hod_reviewed_by = request.user
            folder.hod_decision = 'APPROVED'
            folder.hod_notes = notes
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='APPROVED_BY_HOD',
                changed_by=request.user,
                notes=f'Final approval by HOD: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='FOLDER_APPROVED',
                title='Course Folder Approved - Final',
                message=f'Your course folder for {folder.course.code} - {folder.section} has been approved by the HOD. The review process is complete.',
                folder=folder
            )
            
            return Response({
                'message': 'Folder approved successfully (Final)',
                'folder': CourseFolderDetailSerializer(folder).data
            })
        
        elif decision == 'reject':
            if not notes:
                return Response(
                    {'error': 'Remarks are required when rejecting a folder'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            folder.status = 'REJECTED_BY_HOD'
            folder.hod_reviewed_at = timezone.now()
            folder.hod_reviewed_by = request.user
            folder.hod_decision = 'REJECTED'
            folder.hod_notes = notes
            
            # Clear audit assignments as the folder is being returned for correction
            folder.audit_assignments.all().delete()
            
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='REJECTED_BY_HOD',
                changed_by=request.user,
                notes=f'Rejected by HOD: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='FOLDER_RETURNED',
                title='Course Folder Rejected by HOD',
                message=f'Your course folder for {folder.course.code} - {folder.section} has been rejected by the HOD. Please check remarks and correct.',
                folder=folder
            )
            
            return Response({
                'message': 'Folder rejected by HOD',
                'folder': CourseFolderDetailSerializer(folder).data
            })
        
        return Response(
            {'error': 'Invalid decision. Use "approve" or "reject"'},
            status=status.HTTP_400_BAD_REQUEST
        )

    @action(detail=True, methods=['post'])
    def revert_decision(self, request, pk=None):
        """Allow Coordinator, Convener, or HOD to revert their decision (undo a miss-click).
        
        This action enables users to undo their previous approve/reject decision
        if the next person in the workflow has not yet acted upon it.
        """
        folder = self.get_object()
        user = request.user
        notes = request.data.get('notes', 'Decision reverted by user')

        # 1. HOD LEVEL: Revert from APPROVED_BY_HOD or REJECTED_BY_HOD back to SUBMITTED_TO_HOD
        if folder.status in ['APPROVED_BY_HOD', 'REJECTED_BY_HOD']:
            if not user.has_role('HOD'):
                return Response(
                    {'error': 'Only HODs can revert HOD decisions.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            
            previous_status = folder.status
            folder.status = 'SUBMITTED_TO_HOD'
            folder.hod_reviewed_at = None
            folder.hod_reviewed_by = None
            folder.hod_decision = None
            folder.hod_notes = ''
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='SUBMITTED_TO_HOD',
                changed_by=user,
                notes=f'HOD reverted decision from {previous_status}: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='OTHER',
                title='HOD Re-evaluating Your Folder',
                message=f'The HOD is re-evaluating your course folder for {folder.course.code} - {folder.section}.',
                folder=folder
            )
            
            return Response({
                'message': 'Decision reverted successfully. Folder is now awaiting HOD review.',
                'folder': CourseFolderDetailSerializer(folder).data
            })

        # 2. CONVENER LEVEL: Revert from SUBMITTED_TO_HOD or REJECTED_BY_CONVENER back to AUDIT_COMPLETED
        elif folder.status in ['SUBMITTED_TO_HOD', 'REJECTED_BY_CONVENER']:
            if not user.has_role('CONVENER'):
                return Response(
                    {'error': 'Only conveners can revert convener decisions.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            
            previous_status = folder.status
            folder.status = 'AUDIT_COMPLETED'
            folder.convener_notes = ''
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='AUDIT_COMPLETED',
                changed_by=user,
                notes=f'Convener reverted decision from {previous_status}: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='OTHER',
                title='Convener Re-evaluating Your Folder',
                message=f'The convener is re-evaluating your course folder for {folder.course.code} - {folder.section}.',
                folder=folder
            )
            
            return Response({
                'message': 'Decision reverted successfully. Folder is now awaiting convener review.',
                'folder': CourseFolderDetailSerializer(folder).data
            })

        # 3. COORDINATOR LEVEL: Revert from APPROVED_COORDINATOR or REJECTED_COORDINATOR back to SUBMITTED
        elif folder.status in ['APPROVED_COORDINATOR', 'REJECTED_COORDINATOR']:
            if not user.has_role('COORDINATOR'):
                return Response(
                    {'error': 'Only coordinators can revert coordinator decisions.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            
            previous_status = folder.status
            folder.status = 'SUBMITTED'
            folder.coordinator_reviewed_at = None
            folder.coordinator_reviewed_by = None
            folder.coordinator_notes = ''
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='SUBMITTED',
                changed_by=user,
                notes=f'Coordinator reverted decision from {previous_status}: {notes}'
            )
            
            # Notify faculty
            Notification.objects.create(
                user=folder.faculty.user,
                notification_type='OTHER',
                title='Coordinator Re-evaluating Your Folder',
                message=f'The coordinator is re-evaluating your course folder for {folder.course.code} - {folder.section}.',
                folder=folder
            )
            
            return Response({
                'message': 'Decision reverted successfully. Folder is now awaiting coordinator review.',
                'folder': CourseFolderDetailSerializer(folder).data
            })

        return Response(
            {'error': f'Cannot revert folder with current status: {folder.status}. Either the next person has already acted upon it, or you do not have permission.'},
            status=status.HTTP_400_BAD_REQUEST
        )

    @action(detail=True, methods=['post'])
    def reset_audit_feedback(self, request, pk=None):
        """Allow an Audit Member to reset their submitted feedback (undo a miss-click).
        
        This action enables audit members to undo their previous submission
        so they can re-submit with corrected information.
        """
        # Use direct lookup to bypass role-based queryset filtering
        try:
            folder = CourseFolder.objects.get(pk=pk)
        except CourseFolder.DoesNotExist:
            return Response({'error': 'Course folder not found'}, status=status.HTTP_404_NOT_FOUND)
        
        user = request.user
        
        # Check if user has any audit role
        has_audit_role = any(user.has_role(r) for r in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR'])
        if not has_audit_role:
            return Response(
                {'error': 'Only audit team members can reset their feedback'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Get the user's assignment for this folder
        try:
            assignment = AuditAssignment.objects.get(folder=folder, auditor=user)
        except AuditAssignment.DoesNotExist:
            return Response(
                {'error': 'You are not assigned to audit this folder'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Check if feedback was actually submitted
        if not assignment.feedback_submitted:
            return Response(
                {'error': 'You have not submitted feedback for this folder yet'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Prevent reset if folder has moved past audit stage
        if folder.status not in ['UNDER_AUDIT', 'AUDIT_COMPLETED']:
            return Response(
                {'error': f'Cannot reset feedback - folder has already moved to status {folder.status}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Reset the assignment
        assignment.feedback_submitted = False
        assignment.feedback_submitted_at = None
        assignment.decision = 'PENDING'
        assignment.remarks = ''
        assignment.ratings = {}
        # Optionally delete the uploaded file
        if assignment.feedback_file:
            assignment.feedback_file.delete(save=False)
            assignment.feedback_file = None
        assignment.save()
        
        # If folder was AUDIT_COMPLETED, revert to UNDER_AUDIT since not all auditors have submitted now
        if folder.status == 'AUDIT_COMPLETED':
            folder.status = 'UNDER_AUDIT'
            folder.audit_completed_at = None
            folder.save()
            
            # Create status history
            FolderStatusHistory.objects.create(
                folder=folder,
                status='UNDER_AUDIT',
                changed_by=user,
                notes='Audit feedback reset by auditor - reverting to UNDER_AUDIT'
            )
        
        return Response({
            'message': 'Your audit feedback has been reset. You can now re-submit your evaluation.',
            'assignment_id': assignment.id
        })
    
    @action(detail=True, methods=['get'])
    def check_completeness(self, request, pk=None):
        """Check if folder has all required components"""
        folder = self.get_object()
        is_complete, message = folder.check_completeness()
        
        return Response({
            'is_complete': is_complete,
            'message': message
        })

    def _compute_audit_summary(self, folder: CourseFolder):
        assignments = folder.audit_assignments.all()
        total = assignments.count()
        counts = {'APPROVED': 0, 'REJECTED': 0, 'PENDING': 0}
        # aggregate ratings by key
        sums = {}
        counts_by_key = {}
        for a in assignments:
            dec = (a.decision or 'PENDING').upper()
            if dec not in counts:
                dec = 'PENDING'
            counts[dec] += 1
            if isinstance(a.ratings, dict):
                for k, v in a.ratings.items():
                    try:
                        val = float(v)
                    except Exception:
                        continue
                    sums[k] = sums.get(k, 0.0) + val
                    counts_by_key[k] = counts_by_key.get(k, 0) + 1

        avg = {k: (sums[k] / counts_by_key[k]) for k in sums.keys() if counts_by_key.get(k)}
        if counts['REJECTED'] > 0:
            overall = 'REJECTED'
        elif counts['PENDING'] > 0:
            overall = 'PENDING'
        elif counts['APPROVED'] > 0:
            overall = 'APPROVED'
        else:
            overall = 'PENDING'

        return {
            'total_assignments': total,
            'decisions': counts,
            'overall_decision': overall,
            'average_ratings': avg,
        }

    def _build_cover_pdf_bytes(self, folder: CourseFolder, summary: dict) -> bytes:
        """Optionally build a single-page cover PDF summarizing audit using reportlab if available."""
        if canvas is None or A4 is None:
            return b''
        buffer = io.BytesIO()
        c = canvas.Canvas(buffer, pagesize=A4)
        width, height = A4
        y = height - 50
        c.setFont("Helvetica-Bold", 18)
        c.drawString(50, y, "Consolidated Audit Report")
        y -= 30
        c.setFont("Helvetica", 11)
        c.drawString(50, y, f"Course: {folder.course.code} - {folder.course.title}")
        y -= 18
        c.drawString(50, y, f"Section: {folder.section}    Term: {folder.term.session_term}")
        y -= 18
        c.drawString(50, y, f"Faculty: {folder.faculty.user.full_name}")
        y -= 24
        c.setFont("Helvetica-Bold", 12)
        c.drawString(50, y, "Summary")
        y -= 16
        c.setFont("Helvetica", 11)
        c.drawString(50, y, f"Assignments: {summary.get('total_assignments', 0)}")
        y -= 16
        decisions = summary.get('decisions', {})
        c.drawString(50, y, f"Approved: {decisions.get('APPROVED', 0)}  Rejected: {decisions.get('REJECTED', 0)}  Pending: {decisions.get('PENDING', 0)}")
        y -= 16
        c.drawString(50, y, f"Overall Decision: {summary.get('overall_decision', 'PENDING')}")
        y -= 24
        c.setFont("Helvetica-Bold", 12)
        c.drawString(50, y, "Average Ratings")
        y -= 16
        c.setFont("Helvetica", 11)
        for k, v in (summary.get('average_ratings') or {}).items():
            c.drawString(50, y, f"{k}: {round(v, 2)} / 5")
            y -= 14
            if y < 80:
                break  # keep cover concise
        c.showPage()
        c.save()
        buffer.seek(0)
        return buffer.read()

    def _merge_pdfs(self, pdf_bytes_list: list[bytes]) -> bytes:
        if not PdfMerger:
            return b''
        merger = PdfMerger()
        for b in pdf_bytes_list:
            try:
                merger.append(PdfReader(io.BytesIO(b)))
            except Exception:
                continue
        out = io.BytesIO()
        merger.write(out)
        merger.close()
        out.seek(0)
        return out.read()

    def _build_single_auditor_pdf(self, folder: CourseFolder, assignment: AuditAssignment, ratings: dict, remarks: str) -> bytes:
        """Build a professional one-page PDF for a single auditor's submission using reportlab."""
        try:
            return pdf_utils.generate_audit_report_pdf(folder, assignment, ratings, remarks)
        except Exception as e:
            print(f"Error generating audit report PDF: {e}")
            return b''

    @action(detail=True, methods=['get'])
    def audit_reports(self, request, pk=None):
        """Return per-auditor reports (ratings/remarks/PDF URLs) and a computed summary for Convener/HOD/Admin."""
        folder = self.get_object()
        role = request.user.role
        if role not in ['CONVENER', 'HOD', 'ADMIN']:
            return Response({'error': 'Not permitted'}, status=status.HTTP_403_FORBIDDEN)
        if role in ['CONVENER', 'HOD'] and folder.department_id != request.user.department_id:
            return Response({'error': 'Out of scope'}, status=status.HTTP_403_FORBIDDEN)

        assignments = folder.audit_assignments.select_related('auditor').all()
        items = []
        for a in assignments:
            items.append({
                'id': a.id,
                'auditor': {
                    'id': a.auditor_id,
                    'name': a.auditor.full_name,
                },
                'submitted': a.feedback_submitted,
                'decision': a.decision,
                'remarks': a.remarks,
                'ratings': a.ratings or {},
                'file_url': request.build_absolute_uri(a.feedback_file.url) if a.feedback_file else None,
                'submitted_at': a.feedback_submitted_at,
            })

        summary = self._compute_audit_summary(folder)
        consolidated_url = request.build_absolute_uri(folder.consolidated_pdf.url) if folder.consolidated_pdf else None

        return Response({
            'folder': {
                'id': folder.id,
                'course': {'code': folder.course.code, 'title': folder.course.title},
                'section': folder.section,
                'term': folder.term.session_term,
                'faculty': folder.faculty.user.full_name,
                'status': folder.status,
                'consolidated_pdf_url': consolidated_url,
            },
            'assignments': items,
            'summary': summary,
        })

    @action(detail=True, methods=['post'])
    def generate_consolidated_pdf(self, request, pk=None):
        """Merge all auditor PDFs into a single consolidated PDF; optionally prepend a cover page."""
        if not PdfMerger:
            return Response({'error': 'PDF merger backend not available on server'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        folder = self.get_object()
        role = request.user.role
        if role not in ['CONVENER', 'HOD', 'ADMIN']:
            return Response({'error': 'Not permitted'}, status=status.HTTP_403_FORBIDDEN)
        if role in ['CONVENER', 'HOD'] and folder.department_id != request.user.department_id:
            return Response({'error': 'Out of scope'}, status=status.HTTP_403_FORBIDDEN)

        # collect PDFs from assignments
        pdf_bytes_list = []
        # optional cover page
        summary = self._compute_audit_summary(folder)
        cover = self._build_cover_pdf_bytes(folder, summary)
        if cover:
            pdf_bytes_list.append(cover)

        for a in folder.audit_assignments.all():
            if a.feedback_file and hasattr(a.feedback_file, 'open'):
                try:
                    with a.feedback_file.open('rb') as f:
                        pdf_bytes_list.append(f.read())
                except Exception:
                    continue

        if not pdf_bytes_list:
            return Response({'error': 'No auditor PDFs to merge'}, status=status.HTTP_400_BAD_REQUEST)

        merged_bytes = self._merge_pdfs(pdf_bytes_list)
        if not merged_bytes:
            return Response({'error': 'Failed to merge PDFs'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        ts = datetime.now().strftime('%Y%m%d_%H%M%S')
        filename = f"consolidated_{folder.id}_{ts}.pdf"
        folder.consolidated_pdf.save(filename, ContentFile(merged_bytes), save=False)
        folder.pdf_generated_at = timezone.now()
        folder.pdf_generation_status = 'COMPLETED'
        folder.save()

        url = request.build_absolute_uri(folder.consolidated_pdf.url) if folder.consolidated_pdf else None
        # Notify convener/HOD
        Notification.objects.create(
            user=request.user,
            notification_type='PDF_GENERATED',
            title='Consolidated Audit PDF Generated',
            message=f'Consolidated audit PDF generated for {folder.course.code} - {folder.section}.',
            folder=folder,
        )
        # Keep admins informed when a (faculty) user generates audit PDFs
        try:
            if getattr(request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'PDF_GENERATED',
                    'Consolidated Audit PDF Generated',
                    f'Faculty {request.user.full_name} generated a consolidated audit PDF for {folder.course.code} - {folder.section}.',
                    folder
                )
        except Exception:
            pass

        return Response({'message': 'Consolidated PDF generated', 'url': url})

    @action(detail=True, methods=['post'])
    def generate_folder_report(self, request, pk=None):
        """
        Generate a comprehensive course folder report that merges:
        1. Generated PDFs (title page, outline, course log, assessment summary)
        2. All uploaded PDFs (attendance, question papers, model solutions, sample scripts)
        
        This creates a single merged PDF containing everything in the folder.
        """
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner, Coordinator, Convener, HOD, or Admin
        allowed_roles = ['FACULTY', 'COORDINATOR', 'CONVENER', 'HOD', 'ADMIN', 'AUDIT_TEAM', 'AUDIT_MEMBER']
        if user.role not in allowed_roles:
            return Response(
                {'error': 'You do not have permission to generate folder reports'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Faculty can only generate their own folder reports
        if user.role == 'FACULTY' and folder.faculty.user != user:
            return Response(
                {'error': 'You can only generate reports for your own folders'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        try:
            print(f"DEBUG: Generating report for folder {folder.id}")
            # Collect all PDF sections (generated + uploaded)
            pdf_sections = pdf_utils.collect_folder_pdfs(folder)
            
            if not pdf_sections:
                return Response(
                    {'error': 'No content available to generate report'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Extract just the PDF bytes for merging
            pdf_bytes_list = [pdf_bytes for _, pdf_bytes in pdf_sections]
            
            # Merge all PDFs
            try:
                merged_pdf = pdf_utils.merge_pdfs(pdf_bytes_list)
            except ImportError:
                return Response(
                    {'error': 'PDF merging is not available on this server. Please contact administrator.'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
            except Exception as e:
                return Response(
                    {'error': f'Failed to merge PDFs: {str(e)}'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
            
            # Save the merged PDF
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
            filename = f"complete_folder_report_{folder.course.code}_{folder.section}_{timestamp}.pdf"
            
            # Store in consolidated_pdf field (or create a new field if preferred)
            folder.consolidated_pdf.save(filename, ContentFile(merged_pdf), save=False)
            folder.pdf_generated_at = timezone.now()
            folder.pdf_generation_status = 'COMPLETED'
            folder.save()
            
            # Create notification for user
            Notification.objects.create(
                user=user,
                notification_type='PDF_GENERATED',
                title='Complete Folder Report Generated',
                message=f'Complete folder report generated for {folder.course.code} - {folder.section}',
                folder=folder
            )
            # Notify admins when a faculty creates a full report
            try:
                if getattr(user, 'role', None) == 'FACULTY':
                    self._notify_admins(
                        'PDF_GENERATED',
                        'Complete Folder Report Generated',
                        f'Faculty {user.full_name} generated a complete folder report for {folder.course.code} - {folder.section}',
                        folder
                    )
            except Exception:
                pass
            
            # Build response with section information
            sections_info = [{'name': name, 'included': True} for name, _ in pdf_sections]
            
            url = request.build_absolute_uri(folder.consolidated_pdf.url) if folder.consolidated_pdf else None
            
            return Response({
                'message': 'Complete folder report generated successfully',
                'url': url,
                'filename': filename,
                'sections': sections_info,
                'total_sections': len(pdf_sections),
                'generated_at': folder.pdf_generated_at
            })
            
        except Exception as e:
            folder.pdf_generation_status = 'FAILED'
            folder.save()
            
            return Response(
                {'error': f'Failed to generate complete folder report: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


    @action(detail=False, methods=['get'])
    def status_counts(self, request):
        """Diagnostic endpoint: counts of folders per status for convener/admin scope.

        Query params:
          scope_all=1 -> ignore department restriction (convener only)
        """
        user = request.user
        if user.role not in ['CONVENER', 'ADMIN']:
            return Response({'error': 'Not permitted'}, status=status.HTTP_403_FORBIDDEN)
        scope_all = request.query_params.get('scope_all') in ['1', 'true', 'True', 'yes']
        qs = CourseFolder.objects.all()
        if user.role == 'CONVENER' and not scope_all and getattr(user, 'department_id', None):
            qs = qs.filter(department_id=user.department_id)
        from collections import Counter
        counts = Counter(qs.values_list('status', flat=True))
        return Response({'counts': counts})

    @action(detail=False, methods=['get'])
    def audit_queue(self, request):
        """Return folders awaiting convener action (AUDIT_COMPLETED only) regardless of department if scope_all=1.

        Optional query params:
          scope_all=1 -> bypass department scope for convener
        """
        user = request.user
        if user.role not in ['CONVENER', 'ADMIN']:
            return Response({'error': 'Not permitted'}, status=status.HTTP_403_FORBIDDEN)
        scope_all = request.query_params.get('scope_all') in ['1', 'true', 'True', 'yes']
        base = CourseFolder.objects.filter(status='AUDIT_COMPLETED')
        if user.role == 'CONVENER' and not scope_all and getattr(user, 'department_id', None):
            base = base.filter(department_id=user.department_id)
        data = []
        for f in base.select_related('course', 'faculty__user', 'term', 'department', 'program'):
            data.append({
                'id': f.id,
                'course': {'code': f.course.code, 'title': f.course.title},
                'section': f.section,
                'faculty_name': f.faculty.user.full_name,
                'department_name': f.department.name,
                'term_name': f.term.session_term,
                'status': f.status,
            })
        return Response(data)

    # Project Report File Upload/Download
    @action(detail=True, methods=['post'], url_path='upload-project-report', parser_classes=[MultiPartParser, FormParser])
    def upload_project_report(self, request, pk=None):
        """Upload project report PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only (unless in DRAFT/REJECTED status)
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only upload files to your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot upload file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        file = request.FILES.get('file')
        if not file:
            return Response({'error': 'File is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file type
        if not file.name.endswith('.pdf'):
            return Response({'error': 'Only PDF files are allowed'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file size (20MB max)
        if file.size > 20 * 1024 * 1024:
            return Response({'error': 'File size must not exceed 20MB'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Delete old file if exists
        if folder.project_report_file:
            folder.project_report_file.delete(save=False)
        
        # Save new file
        folder.project_report_file = file
        folder.save()
        
        # Update outline_content with metadata
        outline = folder.outline_content or {}
        outline['projectReport'] = {
            'fileName': file.name,
            'uploadDate': timezone.now().isoformat(),
            'fileSize': file.size
        }
        folder.outline_content = outline
        folder.save()
        
        return Response({
            'message': 'Project report uploaded successfully',
            'file_url': request.build_absolute_uri(folder.project_report_file.url) if folder.project_report_file else None,
            'file_name': file.name,
            'file_size': file.size
        })

    @action(detail=True, methods=['get'], url_path='download-project-report')
    def download_project_report(self, request, pk=None):
        """Download project report PDF file"""
        folder = self.get_object()
        
        if not folder.project_report_file:
            return Response({'error': 'Project report file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        from django.http import FileResponse
        return FileResponse(folder.project_report_file.open('rb'), as_attachment=True, filename=folder.project_report_file.name.split('/')[-1])

    @action(detail=True, methods=['delete'], url_path='delete-project-report')
    def delete_project_report(self, request, pk=None):
        """Delete project report PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only delete files from your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot delete file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not folder.project_report_file:
            return Response({'error': 'Project report file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Delete the file
        folder.project_report_file.delete(save=False)
        folder.project_report_file = None
        folder.save()
        
        # Remove from outline_content
        outline = folder.outline_content or {}
        if 'projectReport' in outline:
            del outline['projectReport']
        folder.outline_content = outline
        folder.save()
        
        return Response({'message': 'Project report deleted successfully'})

    # Course Result File Upload/Download
    @action(detail=True, methods=['post'], url_path='upload-course-result', parser_classes=[MultiPartParser, FormParser])
    def upload_course_result(self, request, pk=None):
        """Upload course result PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only (unless in DRAFT/REJECTED status)
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only upload files to your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot upload file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        file = request.FILES.get('file')
        if not file:
            return Response({'error': 'File is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file type
        if not file.name.endswith('.pdf'):
            return Response({'error': 'Only PDF files are allowed'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file size (20MB max)
        if file.size > 20 * 1024 * 1024:
            return Response({'error': 'File size must not exceed 20MB'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Delete old file if exists
        if folder.course_result_file:
            folder.course_result_file.delete(save=False)
        
        # Save new file
        folder.course_result_file = file
        folder.save()
        
        # Update outline_content with metadata
        outline = folder.outline_content or {}
        outline['courseResult'] = {
            'fileName': file.name,
            'uploadDate': timezone.now().isoformat(),
            'fileSize': file.size
        }
        folder.outline_content = outline
        folder.save()
        
        return Response({
            'message': 'Course result uploaded successfully',
            'file_url': request.build_absolute_uri(folder.course_result_file.url) if folder.course_result_file else None,
            'file_name': file.name,
            'file_size': file.size
        })

    @action(detail=True, methods=['get'], url_path='download-course-result')
    def download_course_result(self, request, pk=None):
        """Download course result PDF file"""
        folder = self.get_object()
        
        if not folder.course_result_file:
            return Response({'error': 'Course result file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        from django.http import FileResponse
        return FileResponse(folder.course_result_file.open('rb'), as_attachment=True, filename=folder.course_result_file.name.split('/')[-1])

    @action(detail=True, methods=['delete'], url_path='delete-course-result')
    def delete_course_result(self, request, pk=None):
        """Delete course result PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only delete files from your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot delete file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not folder.course_result_file:
            return Response({'error': 'Course result file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Delete the file
        folder.course_result_file.delete(save=False)
        folder.course_result_file = None
        folder.save()
        
        # Remove from outline_content
        outline = folder.outline_content or {}
        if 'courseResult' in outline:
            del outline['courseResult']
        folder.outline_content = outline
        folder.save()
        
        return Response({'message': 'Course result deleted successfully'})

    # CLO Assessment File Upload/Download
    @action(detail=True, methods=['post'], url_path='upload-clo-assessment', parser_classes=[MultiPartParser, FormParser])
    def upload_clo_assessment(self, request, pk=None):
        """Upload CLO assessment PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only (unless in DRAFT/REJECTED status)
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only upload files to your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot upload file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        file = request.FILES.get('file')
        if not file:
            return Response({'error': 'File is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file type
        if not file.name.endswith('.pdf'):
            return Response({'error': 'Only PDF files are allowed'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file size (20MB max)
        if file.size > 20 * 1024 * 1024:
            return Response({'error': 'File size must not exceed 20MB'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Delete old file if exists
        if folder.clo_assessment_file:
            folder.clo_assessment_file.delete(save=False)
        
        # Save new file
        folder.clo_assessment_file = file
        folder.save()
        
        # Update outline_content with metadata
        outline = folder.outline_content or {}
        outline['cloAssessment'] = {
            'fileName': file.name,
            'uploadDate': timezone.now().isoformat(),
            'fileSize': file.size
        }
        folder.outline_content = outline
        folder.save()
        
        return Response({
            'message': 'CLO assessment uploaded successfully',
            'file_url': request.build_absolute_uri(folder.clo_assessment_file.url) if folder.clo_assessment_file else None,
            'file_name': file.name,
            'file_size': file.size
        })

    @action(detail=True, methods=['get'], url_path='download-clo-assessment')
    def download_clo_assessment(self, request, pk=None):
        """Download CLO assessment PDF file"""
        folder = self.get_object()
        
        if not folder.clo_assessment_file:
            return Response({'error': 'CLO assessment file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        from django.http import FileResponse
        return FileResponse(folder.clo_assessment_file.open('rb'), as_attachment=True, filename=folder.clo_assessment_file.name.split('/')[-1])

    @action(detail=True, methods=['delete'], url_path='delete-clo-assessment')
    def delete_clo_assessment(self, request, pk=None):
        """Delete CLO assessment PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only delete files from your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot delete file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not folder.clo_assessment_file:
            return Response({'error': 'CLO assessment file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Delete the file
        folder.clo_assessment_file.delete(save=False)
        folder.clo_assessment_file = None
        folder.save()
        
        # Remove from outline_content
        outline = folder.outline_content or {}
        if 'cloAssessment' in outline:
            del outline['cloAssessment']
        folder.outline_content = outline
        folder.save()
        
        return Response({'message': 'CLO assessment deleted successfully'})

    # Folder Review Report File Upload/Download
    @action(detail=True, methods=['post'], url_path='upload-folder-review-report', parser_classes=[MultiPartParser, FormParser])
    def upload_folder_review_report(self, request, pk=None):
        """Upload Folder Review Report PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only (unless in DRAFT/REJECTED status)
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only upload files to your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot upload file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        file = request.FILES.get('file')
        if not file:
            return Response({'error': 'File is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file type
        if not file.name.endswith('.pdf'):
            return Response({'error': 'Only PDF files are allowed'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate file size (20MB max)
        if file.size > 20 * 1024 * 1024:
            return Response({'error': 'File size must not exceed 20MB'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Delete old file if exists
        if folder.folder_review_report_file:
            folder.folder_review_report_file.delete(save=False)
        
        # Save new file
        folder.folder_review_report_file = file
        folder.save()
        
        # Update outline_content with metadata
        outline = folder.outline_content or {}
        outline['folderReviewReport'] = {
            'fileName': file.name,
            'uploadDate': timezone.now().isoformat(),
            'fileSize': file.size
        }
        folder.outline_content = outline
        folder.save()
        
        return Response({
            'message': 'Folder review report uploaded successfully',
            'file_url': request.build_absolute_uri(folder.folder_review_report_file.url) if folder.folder_review_report_file else None,
            'file_name': file.name,
            'file_size': file.size
        })

    @action(detail=True, methods=['get'], url_path='download-folder-review-report')
    def download_folder_review_report(self, request, pk=None):
        """Download Folder Review Report PDF file"""
        folder = self.get_object()
        
        if not folder.folder_review_report_file:
            return Response({'error': 'Folder review report file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        from django.http import FileResponse
        return FileResponse(folder.folder_review_report_file.open('rb'), as_attachment=True, filename=folder.folder_review_report_file.name.split('/')[-1])

    @action(detail=True, methods=['delete'], url_path='delete-folder-review-report')
    def delete_folder_review_report(self, request, pk=None):
        """Delete Folder Review Report PDF file"""
        folder = self.get_object()
        user = request.user
        
        # Permission check: Faculty owner only
        if hasattr(user, 'faculty_profile') and folder.faculty != user.faculty_profile:
            return Response({'error': 'You can only delete files from your own folders'}, status=status.HTTP_403_FORBIDDEN)
        
        # Check if folder is editable
        if folder.status not in ['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']:
            return Response({'error': f'Cannot delete file when folder status is {folder.status}'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not folder.folder_review_report_file:
            return Response({'error': 'Folder review report file not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Delete the file
        folder.folder_review_report_file.delete(save=False)
        folder.folder_review_report_file = None
        folder.save()
        
        # Remove from outline_content
        outline = folder.outline_content or {}
        if 'folderReviewReport' in outline:
            del outline['folderReviewReport']
        folder.outline_content = outline
        folder.save()
        
        return Response({'message': 'Folder review report deleted successfully'})



class FolderComponentViewSet(viewsets.ModelViewSet):
    """ViewSet for folder components (file uploads)"""
    serializer_class = FolderComponentSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Return components scoped to the requesting user's access level."""
        queryset = FolderComponent.objects.select_related('folder', 'folder__faculty__user')

        # Limit scope based on role so users only see their accessible folders
        user = self.request.user
        role = getattr(user, 'role', None)

        if role == 'FACULTY':
            queryset = queryset.filter(folder__faculty__user=user)
        elif role == 'COORDINATOR':
            queryset = queryset.filter(
                Q(folder__program=user.program) | Q(folder__department=user.department)
            )
        elif role == 'CONVENER':
            queryset = queryset.filter(folder__department=user.department)
        elif role == 'HOD':
            queryset = queryset.filter(folder__department=user.department)
        elif role in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR']:
            queryset = queryset.filter(folder__audit_assignments__auditor=user)
        elif role != 'ADMIN':
            # Default to denying access for any other roles
            queryset = queryset.none()

        folder_id = self.request.query_params.get('folder')
        if folder_id:
            queryset = queryset.filter(folder_id=folder_id)

        return queryset.distinct()

    def perform_create(self, serializer):
        folder_id = self.request.data.get('folder')
        if not folder_id:
            raise serializers.ValidationError({'folder': 'Folder is required.'})

        try:
            folder = CourseFolder.objects.get(id=folder_id)
        except CourseFolder.DoesNotExist:
            raise serializers.ValidationError({'folder': 'Invalid folder selected.'})

        entry = serializer.save(folder=folder)
        # Notify admins when faculty creates a log entry
        try:
            if getattr(self.request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'OTHER',
                    'Course Log Entry Added',
                    f"Faculty {self.request.user.full_name} added a course log entry (lecture {entry.lecture_number}) for {folder.course.code} - {folder.section}",
                    folder
                )
        except Exception:
            pass
    
    def get_serializer_class(self):
        if self.action == 'create':
            return ComponentUploadSerializer
        return FolderComponentSerializer
    
    def perform_create(self, serializer):
        comp = serializer.save(uploaded_by=self.request.user)
        # Inform admins when faculty uploads a new component for oversight
        try:
            if getattr(self.request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'OTHER',
                    'Folder Component Uploaded',
                    f"Faculty {self.request.user.full_name} uploaded '{comp.title}' to {comp.folder.course.code} - {comp.folder.section}",
                    comp.folder
                )
        except Exception:
            pass


class AssessmentViewSet(viewsets.ModelViewSet):
    """ViewSet for assessments"""
    serializer_class = AssessmentSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    
    def get_queryset(self):
        queryset = Assessment.objects.select_related('folder', 'folder__faculty__user')

        user = self.request.user
        role = getattr(user, 'role', None)

        if role == 'FACULTY':
            queryset = queryset.filter(folder__faculty__user=user)
        elif role == 'COORDINATOR':
            queryset = queryset.filter(
                Q(folder__program=user.program) | Q(folder__department=user.department)
            )
        elif role in ['CONVENER', 'HOD']:
            queryset = queryset.filter(folder__department=user.department)
        elif role in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR']:
            queryset = queryset.filter(folder__audit_assignments__auditor=user)
        elif role != 'ADMIN':
            queryset = queryset.none()

        folder_id = self.request.query_params.get('folder')
        if folder_id:
            queryset = queryset.filter(folder_id=folder_id)

        return queryset.distinct()
    
    def get_serializer_class(self):
        if self.action in ['create', 'update', 'partial_update']:
            return AssessmentUploadSerializer
        return AssessmentSerializer

    def perform_create(self, serializer):
        folder_id = self.request.data.get('folder')
        if not folder_id:
            raise serializers.ValidationError({'folder': 'Folder is required.'})

        try:
            folder = CourseFolder.objects.get(id=folder_id)
        except CourseFolder.DoesNotExist:
            raise serializers.ValidationError({'folder': 'Invalid folder selected.'})

        assessment = serializer.save(folder=folder)
        # Notify admins if faculty created an assessment entry
        try:
            if getattr(self.request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'OTHER',
                    'Assessment Added',
                    f"Faculty {self.request.user.full_name} added assessment '{assessment.title}' for {folder.course.code} - {folder.section}",
                    folder
                )
        except Exception:
            pass


class CourseLogEntryViewSet(viewsets.ModelViewSet):
    """ViewSet for course log entries"""
    serializer_class = CourseLogEntrySerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    
    def get_queryset(self):
        queryset = CourseLogEntry.objects.select_related('folder', 'folder__faculty__user')

        user = self.request.user
        role = getattr(user, 'role', None)

        if role == 'FACULTY':
            queryset = queryset.filter(folder__faculty__user=user)
        elif role == 'COORDINATOR':
            queryset = queryset.filter(
                Q(folder__program=user.program) | Q(folder__department=user.department)
            )
        elif role in ['CONVENER', 'HOD']:
            queryset = queryset.filter(folder__department=user.department)
        elif role in ['AUDIT_TEAM', 'AUDIT_MEMBER', 'EVALUATOR']:
            queryset = queryset.filter(folder__audit_assignments__auditor=user)
        elif role != 'ADMIN':
            queryset = queryset.none()

        folder_id = self.request.query_params.get('folder')
        if folder_id:
            queryset = queryset.filter(folder_id=folder_id)

        return queryset.distinct()

    @action(detail=True, methods=['post'], url_path='upload-attendance', parser_classes=[MultiPartParser, FormParser])
    def upload_attendance(self, request, pk=None):
        """Attach or replace attendance sheet for a specific lecture."""
        log_entry = self.get_object()
        attendance_file = request.FILES.get('attendance_sheet')

        if not attendance_file:
            return Response({'error': 'Attendance file is required'}, status=status.HTTP_400_BAD_REQUEST)

        if attendance_file.size > 20 * 1024 * 1024:
            return Response({'error': 'Attendance file must not exceed 20MB.'}, status=status.HTTP_400_BAD_REQUEST)

        if log_entry.attendance_sheet:
            log_entry.attendance_sheet.delete(save=False)

        log_entry.attendance_sheet = attendance_file
        log_entry.save()

        # Notify admins about attendance upload if performed by faculty
        try:
            if getattr(request.user, 'role', None) == 'FACULTY':
                self._notify_admins(
                    'OTHER',
                    'Attendance Uploaded',
                    f"Faculty {request.user.full_name} uploaded an attendance sheet for {log_entry.folder.course.code} - {log_entry.folder.section} (lecture {log_entry.lecture_number})",
                    log_entry.folder
                )
        except Exception:
            pass

        serializer = self.get_serializer(log_entry)
        return Response(serializer.data, status=status.HTTP_200_OK)


class NotificationViewSet(viewsets.ModelViewSet):
    """ViewSet for user notifications"""
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'delete']
    
    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)
    
    @action(detail=True, methods=['post'])
    def acknowledge(self, request, pk=None):
        """Mark notification as read"""
        notification = self.get_object()
        notification.is_read = True
        notification.acknowledged_at = timezone.now()
        notification.save()
        
        serializer = self.get_serializer(notification)
        return Response(serializer.data)
    
    @action(detail=False, methods=['post'])
    def mark_all_read(self, request):
        """Mark all notifications as read"""
        Notification.objects.filter(
            user=request.user,
            is_read=False
        ).update(
            is_read=True,
            acknowledged_at=timezone.now()
        )
        
        return Response({'message': 'All notifications marked as read'})

