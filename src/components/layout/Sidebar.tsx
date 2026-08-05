import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
    Home,
    User,
    Calendar,
    BookOpen,
    Users,
    Building2,
    FolderKanban,
    LogOut,
    Check,
    AlertCircle,
    FileCheck,
    Bell,
    FolderOpen,
    ChevronRight,
    ChevronDown,
    Folder as FolderIcon,
    FileText,
    Star,
    Send,
} from 'lucide-react';
import { courseFoldersAPI } from '../../services/api';

interface SidebarProps {
    userRole?: 'admin' | 'faculty' | 'supervisor' | 'coordinator' | 'audit' | 'convener' | 'hod';
}

interface MenuItem {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    path: string;
    hasSubmenu?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({ userRole }) => {
    const location = useLocation();
    const navigate = useNavigate();
    const { logout, user, activeRole } = useAuth();
    const [loadingFolders, setLoadingFolders] = useState(false);
    const [folders, setFolders] = useState<any[]>([]);
    const [myCoursesOpen, setMyCoursesOpen] = useState(true);
    const [completedOpen, setCompletedOpen] = useState(true);
    const [pendingOpen, setPendingOpen] = useState(true);
    const [submittedOpen, setSubmittedOpen] = useState(true);
    const [openFolderIds, setOpenFolderIds] = useState<Record<number, boolean>>({});
    const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
    const [folderAssignments, setFolderAssignments] = useState<Record<number, any[]>>({});
    const [folderQuizzes, setFolderQuizzes] = useState<Record<number, any[]>>({});
    // Coordinator: folders awaiting my review
    const [reviewFolders, setReviewFolders] = useState<any[]>([]);
    const [reviewOpen, setReviewOpen] = useState(true);

    const handleLogout = async () => {
        await logout();
        navigate('/login');
    };

    // Determine the actual user role from context - now uses activeRole for multi-role support
    const getActualUserRole = (): 'admin' | 'faculty' | 'supervisor' | 'coordinator' | 'audit' | 'convener' | 'hod' => {
        // First, check if userRole prop is provided (for backwards compatibility)
        if (userRole) {
            if (userRole === 'faculty') {
                if (user?.role === 'SUPERVISOR') return 'supervisor';
                return 'faculty';
            }
            return userRole;
        }

        // Use activeRole from context for multi-role support
        const roleToCheck = activeRole || user?.role;
        if (!roleToCheck) return 'admin';

        // Map user roles to sidebar roles
        const roleMapping: Record<string, 'admin' | 'faculty' | 'supervisor' | 'coordinator' | 'audit' | 'convener' | 'hod'> = {
            'ADMIN': 'admin',
            'CONVENER': 'convener',
            'HOD': 'hod',
            'COORDINATOR': 'coordinator',
            'FACULTY': 'faculty',
            'SUPERVISOR': 'supervisor',
            'AUDIT_TEAM': 'audit',
            'AUDIT_MEMBER': 'audit',
            'EVALUATOR': 'audit',
        };

        return roleMapping[roleToCheck] || 'admin';
    };

    const actualRole = getActualUserRole();

    // Fetch real-time folders for faculty and audit roles
    useEffect(() => {
        let mounted = true;
        if (actualRole === 'faculty' || actualRole === 'coordinator' || actualRole === 'audit' || actualRole === 'convener' || actualRole === 'hod') {
            setLoadingFolders(true);
            const apiCall = actualRole === 'audit'
                // Use getAll with assigned_to_me for audit/evaluators since my_audit_reports endpoint is restricted
                ? courseFoldersAPI.getAll({ assigned_to_me: 1, active_role: 'AUDIT_MEMBER' })
                : courseFoldersAPI.getMyFolders();



            apiCall
                .then((res: any) => {
                    if (!mounted) return;
                    // Standard folder list handling for all roles including audit
                    const data = Array.isArray(res.data) ? res.data : (res.data?.results || res.data?.folders || []);
                    setFolders(data);
                    console.log('Folders loaded:', data.length, 'folders');
                })
                .catch((err) => {
                    if (!mounted) return;
                    console.error('Error fetching folders:', err);
                    setFolders([]);
                })
                .finally(() => mounted && setLoadingFolders(false));
        }
        return () => {
            mounted = false;
        };
    }, [actualRole]);

    // Fetch folders assigned to coordinator for review
    useEffect(() => {
        let mounted = true;
        if (actualRole === 'coordinator') {
            courseFoldersAPI
                .getAll({ status: 'SUBMITTED', assigned_to_me: 1, active_role: 'COORDINATOR' })
                .then((res) => {
                    if (!mounted) return;
                    const data = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                    setReviewFolders(data);
                })
                .catch(() => mounted && setReviewFolders([]));
        }
        return () => { mounted = false; };
    }, [actualRole]);

    // HOD: Fetch folders explicitly forwarded to HOD by convener for review
    useEffect(() => {
        let mounted = true;
        if (actualRole === 'hod') {
            // Only show folders that have been forwarded to HOD (SUBMITTED_TO_HOD)
            // Filter by department so HOD only sees folders from their own department
            const params: any = { status: 'SUBMITTED_TO_HOD' };
            if (user?.department) params.department = user.department;
            courseFoldersAPI
                .getAll(params)
                .then((res) => {
                    if (!mounted) return;
                    const assignedData = Array.isArray(res.data) ? res.data : (res.data?.results || []);
                    setReviewFolders(assignedData);
                })
                .catch(() => mounted && setReviewFolders([]));
        }
        return () => { mounted = false; };
    }, [actualRole, user?.department]);

    // Fetch assignments for a specific folder
    const fetchAssignmentsForFolder = async (folderId: number) => {
        try {
            const response = await courseFoldersAPI.getBasic(folderId);
            const assignments = response.data.outline_content?.assignments || [];
            setFolderAssignments(prev => ({ ...prev, [folderId]: assignments }));
        } catch (err) {
            console.error(`Error fetching assignments for folder ${folderId}:`, err);
        }
    };

    // Fetch quizzes for a specific folder
    const fetchQuizzesForFolder = async (folderId: number) => {
        try {
            const response = await courseFoldersAPI.getBasic(folderId);
            const quizzes = response.data.outline_content?.quizzes || [];
            setFolderQuizzes(prev => ({ ...prev, [folderId]: quizzes }));
        } catch (err) {
            console.error(`Error fetching quizzes for folder ${folderId}:`, err);
        }
    };

    // Fetch assignments and quizzes for each folder
    useEffect(() => {
        if ((actualRole === 'faculty' || actualRole === 'coordinator' || actualRole === 'audit' || actualRole === 'convener' || actualRole === 'hod') && folders.length > 0) {
            folders.forEach((folder) => {
                fetchAssignmentsForFolder(folder.id);
                fetchQuizzesForFolder(folder.id);
            });
        }
    }, [folders, actualRole]);

    // Also fetch assignments/quizzes for review folders (coordinator review list)
    useEffect(() => {
        if (actualRole === 'coordinator' && reviewFolders.length > 0) {
            reviewFolders.forEach((folder) => {
                // only fetch if not already present to avoid duplicate API calls
                if (!folderAssignments[folder.id]) fetchAssignmentsForFolder(folder.id);
                if (!folderQuizzes[folder.id]) fetchQuizzesForFolder(folder.id);
            });
        }
    }, [reviewFolders, actualRole]);

    // Listen for assignment updates
    useEffect(() => {
        const handleAssignmentsUpdate = (event: CustomEvent) => {
            const { folderId } = event.detail;
            if (folderId) {
                fetchAssignmentsForFolder(folderId);
            }
        };

        window.addEventListener('assignmentsUpdated', handleAssignmentsUpdate as EventListener);

        return () => {
            window.removeEventListener('assignmentsUpdated', handleAssignmentsUpdate as EventListener);
        };
    }, []);

    // Listen for quiz updates
    useEffect(() => {
        const handleQuizzesUpdate = (event: CustomEvent) => {
            const { folderId } = event.detail;
            if (folderId) {
                fetchQuizzesForFolder(folderId);
            }
        };

        window.addEventListener('quizzesUpdated', handleQuizzesUpdate as EventListener);

        return () => {
            window.removeEventListener('quizzesUpdated', handleQuizzesUpdate as EventListener);
        };
    }, []);

    // Listen for folder updates (status changes)
    useEffect(() => {
        const handleFoldersUpdate = () => {
            if (actualRole === 'faculty' || actualRole === 'audit') {
                setLoadingFolders(true);
                const apiCall = actualRole === 'audit'
                    ? courseFoldersAPI.getAll({ assigned_to_me: 1, active_role: 'AUDIT_MEMBER' })
                    : courseFoldersAPI.getMyFolders();
                apiCall
                    .then((res: any) => {
                        const data = Array.isArray(res.data) ? res.data : (res.data?.results || res.data?.folders || []);
                        setFolders(data);
                    })
                    .catch(() => setFolders([]))
                    .finally(() => setLoadingFolders(false));
            }
        };

        window.addEventListener('foldersUpdated', handleFoldersUpdate);

        return () => {
            window.removeEventListener('foldersUpdated', handleFoldersUpdate);
        };
    }, [actualRole]);

    // Group folders by Pending, Completed, and Submitted
    const groups = useMemo(() => {
        if (actualRole === 'audit') {
            // For audit members:
            // Pending: Active tasks (UNDER_AUDIT) - Rendered in the main "Folders" list
            const pending = folders.filter((f: any) => (f.status || '').toUpperCase() === 'UNDER_AUDIT');

            // Completed: Finished tasks (AUDIT_COMPLETED) - Rendered in the "Completed" list
            const completed = folders.filter((f: any) => (f.status || '').toUpperCase() === 'AUDIT_COMPLETED');

            // Submitted: Not used for audit rendering
            const submitted: any[] = [];

            return { pending, completed, submitted };
        }
        const submittedStatuses = new Set<string>([
            'SUBMITTED',
            'UNDER_REVIEW_BY_COORDINATOR',
            'APPROVED_COORDINATOR',
            'UNDER_AUDIT',
            'AUDIT_COMPLETED',
            'SUBMITTED_TO_HOD',
            'UNDER_REVIEW_BY_HOD',
            'APPROVED_BY_HOD'
        ]);
        // Completed group should include both COMPLETED and all submitted-related statuses
        const completedStatuses = new Set<string>(['COMPLETED', ...Array.from(submittedStatuses)]);
        const submitted: any[] = [];
        const completed: any[] = [];
        const pending: any[] = [];

        for (const f of folders) {
            const status = (f.status || '').toUpperCase();
            if (submittedStatuses.has(status)) {
                submitted.push(f);
            }
            if (completedStatuses.has(status)) {
                completed.push(f);
            }
            if (!submittedStatuses.has(status) && !completedStatuses.has(status)) {
                pending.push(f);
            }
        }
        return { pending, completed, submitted };
    }, [folders, actualRole]);

    const sectionKey = (folderId: number, key: string) => `${folderId}:${key}`;
    const toggleSection = (folderId: number, key: string) =>
        setOpenSections((m) => ({ ...m, [sectionKey(folderId, key)]: !m[sectionKey(folderId, key)] }));
    const isSectionOpen = (folderId: number, key: string) => !!openSections[sectionKey(folderId, key)];

    // Admin menu items
    const adminMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: '/admin/profile' },
        { icon: Home, label: 'Dashboard', path: '/admin/dashboard' },
        { icon: Calendar, label: 'Terms Management', path: '/terms' },
        { icon: BookOpen, label: 'Course Allocation', path: '/course-allocation' },
        { icon: Users, label: 'Faculty Management', path: '/faculty-management' },
        { icon: Users, label: 'Pending Role Requests', path: '/faculty-management/pending' },
        { icon: Building2, label: 'Department', path: '/department' },
        { icon: FolderKanban, label: 'Program', path: '/program' },
        { icon: Bell, label: 'Notifications', path: '/admin/notifications' },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // Faculty menu items (for FACULTY role)
    const facultyMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: '/faculty/profile' },
        { icon: Home, label: 'Dashboard', path: '/faculty/dashboard' },
        { icon: BookOpen, label: 'My Courses', path: '/faculty/courses' },
        { icon: FolderOpen, label: 'Create Course Folder', path: '/faculty/create-folder' },
        { icon: Check, label: 'My Folders', path: '/faculty/folders' },
        { icon: AlertCircle, label: 'Pending Folders', path: '/faculty/pending-folder' },
        { icon: FileCheck, label: 'Accepted Folders', path: '/faculty/accepted-folder' },
        { icon: Bell, label: 'Notifications', path: '/faculty/notifications' },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // Supervisor menu items (for SUPERVISOR role - keeping separate from FACULTY)
    const supervisorMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: '/supervisor/profile' },
        { icon: Home, label: 'Dashboard', path: '/supervisor/dashboard' },
        { icon: BookOpen, label: 'My Courses', path: '/supervisor/courses' },
        { icon: Check, label: 'Completed Folder', path: '/supervisor/completed-folder', hasSubmenu: true },
        { icon: AlertCircle, label: 'Pending Folder', path: '/supervisor/pending-folder', hasSubmenu: true },
        { icon: FileCheck, label: 'Accepted Folder', path: '/supervisor/submitted-folder' },
        { icon: Bell, label: 'Notifications', path: '/supervisor/notifications' },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // Course Coordinator menu items
    const coordinatorMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: '/coordinator/profile' },
        { icon: Home, label: 'Dashboard', path: '/coordinator/dashboard' },
        { icon: BookOpen, label: 'My Courses', path: '/coordinator/courses' },
        { icon: FolderOpen, label: 'Create Course Folder', path: '/coordinator/create-folder' },
        { icon: Check, label: 'My Folders', path: '/coordinator/folders' },
        { icon: AlertCircle, label: 'Pending Folders', path: '/coordinator/pending-folder' },
        { icon: FileCheck, label: 'Accepted Folders', path: '/coordinator/accepted-folder' },
        { icon: FolderKanban, label: 'Folders to Review', path: '/coordinator/review' },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // Audit Team menu items (EVALUATOR)
    // Audit menu items: differentiate base path for AUDIT_MEMBER vs others
    const auditBase = user?.role === 'AUDIT_MEMBER' ? '/audit-member' : '/evaluator';
    const auditMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: `${auditBase}/profile` },
        { icon: Home, label: 'Dashboard', path: `${auditBase}/dashboard` },
        { icon: FolderOpen, label: 'Assigned Folders', path: `${auditBase}/assigned-folders` },
        { icon: FileCheck, label: 'Audit Reports', path: `${auditBase}/reports` },
        { icon: Bell, label: 'Notifications', path: `${auditBase}/notifications` },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // Convener menu items
    const convenerMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: '/convener/profile' },
        { icon: Home, label: 'Dashboard', path: '/convener/dashboard' },
        { icon: Users, label: 'Audit Members', path: '/convener/audit-members' },
        { icon: FolderKanban, label: 'Assign Folders', path: '/convener/assign-courses' },
        { icon: FileCheck, label: 'Review Audits', path: '/convener/review-audits' },
        { icon: FileCheck, label: 'Accepted Folders', path: '/convener/accepted-folder' },
        { icon: Bell, label: 'Notifications', path: '/convener/notifications' },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // HOD menu items
    const hodMenuItems: MenuItem[] = [
        { icon: User, label: 'My Profile', path: '/hod/profile' },
        { icon: Home, label: 'Dashboard', path: '/hod/dashboard' },
        { icon: FolderKanban, label: 'Review Folders', path: '/hod/review' },
        { icon: Users, label: 'Role Requests', path: '/hod/role-requests' },
        { icon: Bell, label: 'Notifications', path: '/hod/notifications' },
        { icon: LogOut, label: 'Log Out', path: '/logout' },
    ];

    // Select menu items based on role
    const getMenuItems = (): MenuItem[] => {
        switch (actualRole) {
            case 'faculty':
                return facultyMenuItems;
            case 'supervisor':
                return supervisorMenuItems;
            case 'coordinator':
                return coordinatorMenuItems;
            case 'audit':
                return auditMenuItems;
            case 'convener':
                return convenerMenuItems;
            case 'hod':
                return hodMenuItems;
            default:
                return adminMenuItems;
        }
    };

    const menuItems = getMenuItems();

    const isActive = (path: string) => location.pathname === path;

    return (
        <div className="w-64 h-screen bg-sidebar text-white flex flex-col fixed left-0 top-0">
            {/* Logo Section */}
            <div className="flex flex-col items-center py-6 border-b border-white/10">
                <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mb-2">
                    <img
                        src="/cust-logo.png"
                        alt="CUST Logo"
                        className="w-14 h-14 object-contain"
                    />
                </div>
                <span className="text-xs font-medium">CUST CFMS</span>
            </div>

            {/* Navigation Menu */}
            <nav className="flex-1 py-4 overflow-y-auto">
                {/* Faculty: render hierarchical My Courses tree */}
                {actualRole === 'faculty' ? (
                    <div>
                        {/* Profile & Dashboard */}
                        <Link
                            to="/faculty/profile"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/faculty/profile') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><User className="w-5 h-5 mr-3" />My Profile</div>
                        </Link>
                        <Link
                            to="/faculty/dashboard"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/faculty/dashboard') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Home className="w-5 h-5 mr-3" />Dashboard</div>
                        </Link>

                        {/* My Courses (parent) */}
                        <button
                            onClick={() => setMyCoursesOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><BookOpen className="w-5 h-5 mr-3" />My Courses</div>
                            {myCoursesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>

                        {myCoursesOpen && (
                            <div className="pl-4">
                                {/* Completed Folder group */}
                                <button
                                    onClick={() => setCompletedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><Check className="w-4 h-4 mr-3" />Completed Folder</div>
                                    {completedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {completedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && (
                                            <div className="px-6 py-2 text-xs text-white/60">Loading…</div>
                                        )}
                                        {!loadingFolders && groups.completed.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No completed folders</div>
                                        )}
                                        {groups.completed.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {/* Read-only minimal view for completed/submitted folders */}
                                                        <Link to={`/faculty/folder/${f.id}/title-page`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-outline`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-log`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/faculty/folder/${f.id}/attendance`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/faculty/folder/${f.id}/lecture-notes`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Assignments
                                                                    </Link>
                                                                    {/* Dynamic Assignment List */}
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Quizzes
                                                                    </Link>
                                                                    {/* Dynamic Quiz List */}
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections */}
                                                        <Link to={`/faculty/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/faculty/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>


                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Pending Folder group */}
                                <button
                                    onClick={() => setPendingOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><AlertCircle className="w-4 h-4 mr-3" />Pending Folder</div>
                                    {pendingOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {pendingOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && (
                                            <div className="px-6 py-2 text-xs text-white/60">Loading…</div>
                                        )}
                                        {!loadingFolders && groups.pending.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No pending folders</div>
                                        )}
                                        {groups.pending.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {/* Primary components */}
                                                        {/* Coordinator Feedback - Show only if rejected */}
                                                        {(f.status === 'REJECTED_COORDINATOR' || f.status === 'REJECTED_BY_CONVENER' || f.status === 'REJECTED_BY_HOD') && (
                                                            <Link
                                                                to={`/faculty/folder/${f.id}/feedback`}
                                                                className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/feedback`) ? 'text-white font-semibold bg-red-600/30' : 'text-red-200 bg-red-600/20'}`}
                                                            >
                                                                <AlertCircle className="w-4 h-4 mr-2 animate-pulse" />
                                                                Feedback
                                                            </Link>
                                                        )}
                                                        <Link to={`/faculty/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/faculty/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/faculty/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                        {/* Assignments (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Assignments
                                                                    </Link>
                                                                    {/* Dynamic Assignment List */}
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Quizzes
                                                                    </Link>
                                                                    {/* Dynamic Quiz List */}
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections: Project Report, Course Result, CLO Assessment */}
                                                        <Link to={`/faculty/folder/${f.id}/report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/project-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/project-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-result`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/course-result`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/faculty/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/clo-assessment`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/clo-assessment`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>

                                                        {/* Submit Folder - Always Last */}
                                                        <Link to={`/faculty/folder/${f.id}/submit`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/submit`) ? 'text-white font-semibold' : 'text-white/80'}`}><Send className="w-4 h-4 mr-2" />Submit Folder</Link>

                                                        {/* Submit Folder */}


                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Submitted Folder group */}
                                <button
                                    onClick={() => setSubmittedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><FileCheck className="w-4 h-4 mr-3" />Submitted Folder</div>
                                    {submittedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {submittedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && (
                                            <div className="px-6 py-2 text-xs text-white/60">Loading…</div>
                                        )}
                                        {!loadingFolders && groups.submitted.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No submitted folders</div>
                                        )}
                                        {groups.submitted.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {/* Read-only view for submitted folders */}
                                                        <Link to={`/faculty/folder/${f.id}/title-page`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-outline`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-log`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/faculty/folder/${f.id}/attendance`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/faculty/folder/${f.id}/lecture-notes`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Assignments
                                                                    </Link>
                                                                    {/* Dynamic Assignment List */}
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Quizzes
                                                                    </Link>
                                                                    {/* Dynamic Quiz List */}
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/faculty/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/faculty/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/faculty/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections */}
                                                        <Link to={`/faculty/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/faculty/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/faculty/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/faculty/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>

                                                        <div className="px-6 py-1 text-xs text-white/60">Status: {f.status_display || f.status}</div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Accepted Folders */}
                        <Link
                            to="/faculty/accepted-folder"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/faculty/accepted-folder') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FileCheck className="w-5 h-5 mr-3" />Accepted Folders</div>
                        </Link>

                        {/* Accepted Folders: only show faculty link here (others will be in their role-specific sidebars) */}

                        {/* (Coordinator accepted link is shown only in Coordinator's sidebar) */}

                        {/* Notifications */}
                        <Link
                            to="/faculty/notifications"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/faculty/notifications') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Bell className="w-5 h-5 mr-3" />Notifications</div>
                        </Link>

                        {/* Logout */}
                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/80 hover:bg-sidebar-hover hover:text-white"
                        >
                            <div className="flex items-center"><LogOut className="w-5 h-5 mr-3" />Log Out</div>
                        </button>
                    </div>
                ) : actualRole === 'coordinator' ? (
                    // Coordinator: Sidebar similar to faculty (My Courses), plus Review Folders list
                    <div>
                        {/* Profile & Dashboard */}
                        <Link
                            to="/coordinator/profile"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/coordinator/profile') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><User className="w-5 h-5 mr-3" />My Profile</div>
                        </Link>
                        <Link
                            to="/coordinator/dashboard"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/coordinator/dashboard') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Home className="w-5 h-5 mr-3" />Dashboard</div>
                        </Link>

                        {/* My Courses (teaching as faculty) */}
                        <button
                            onClick={() => setMyCoursesOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><BookOpen className="w-5 h-5 mr-3" />My Courses</div>
                            {myCoursesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>

                        {myCoursesOpen && (
                            <div className="pl-4">
                                {/* Completed */}
                                <button
                                    onClick={() => setCompletedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><Check className="w-4 h-4 mr-3" />Completed Folder</div>
                                    {completedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {completedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                        {!loadingFolders && groups.completed.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No completed folders</div>
                                        )}
                                        {groups.completed.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        <Link to={`/coordinator/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                        {/* Assignments */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Assignments
                                                                    </Link>
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Quizzes
                                                                    </Link>
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    {/* model-solution + records already shown above; avoid duplication */}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    {/* model-solution + records already shown above; avoid duplication */}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New sections for Completed folders (coordinator) */}
                                                        <Link to={`/coordinator/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                        {/* Removed submit link for coordinator completed folders - coordinators should not submit folders here */}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Pending */}
                                <button
                                    onClick={() => setPendingOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><AlertCircle className="w-4 h-4 mr-3" />Pending Folder</div>
                                    {pendingOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {pendingOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                        {!loadingFolders && groups.pending.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No pending folders</div>
                                        )}
                                        {groups.pending.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {/* Coordinator Feedback - Show only if rejected */}
                                                        {(f.status === 'REJECTED_COORDINATOR' || f.status === 'REJECTED_BY_CONVENER' || f.status === 'REJECTED_BY_HOD') && (
                                                            <Link
                                                                to={`/coordinator/folder/${f.id}/feedback`}
                                                                className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/feedback`) ? 'text-white font-semibold bg-red-600/30' : 'text-red-200 bg-red-600/20'}`}
                                                            >
                                                                <AlertCircle className="w-4 h-4 mr-2 animate-pulse" />
                                                                Feedback
                                                            </Link>
                                                        )}
                                                        <Link to={`/coordinator/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                        {/* Assignments */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Assignments
                                                                    </Link>
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Quizzes
                                                                    </Link>
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections */}
                                                        <Link to={`/coordinator/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>

                                                        {/* Submit Folder - Always Last */}
                                                        <Link to={`/coordinator/folder/${f.id}/submit`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/submit`) ? 'text-white font-semibold' : 'text-white/80'}`}><Send className="w-4 h-4 mr-2" />Submit Folder</Link>

                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Submitted */}
                                <button
                                    onClick={() => setSubmittedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><FileCheck className="w-4 h-4 mr-3" />Submitted Folder</div>
                                    {submittedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {submittedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                        {!loadingFolders && groups.submitted.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No submitted folders</div>
                                        )}
                                        {groups.submitted.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        <Link to={`/coordinator/folder/${f.id}/title-page`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-outline`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-log`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Log</Link>

                                                        {/* Add full assessment tree for submitted folders: Assignments, Quizzes, Midterm, Final */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Assignments
                                                                    </Link>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Quizzes
                                                                    </Link>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/coordinator/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections */}
                                                        <Link to={`/coordinator/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/coordinator/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                        <div className="px-6 py-1 text-xs text-white/60">Status: {f.status_display || f.status}</div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Review Folders (assigned to me as Coordinator) */}
                        <button
                            onClick={() => setReviewOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 mt-2 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><FolderKanban className="w-5 h-5 mr-3" />Review Folders</div>
                            {reviewOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                        {reviewOpen && (
                            <div className="pl-4">
                                {reviewFolders.length === 0 ? (
                                    <div className="px-6 py-2 text-xs text-white/60">No folders awaiting your review</div>
                                ) : (
                                    reviewFolders.map((f: any) => (
                                        <div key={f.id}>
                                            <button
                                                onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                            >
                                                <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                            </button>
                                            {openFolderIds[f.id] && (
                                                <div className="ml-6 mb-2">
                                                    {/* All pages - full tree */}
                                                    <Link to={`/coordinator/folder/${f.id}/title-page?review=1`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/course-outline?review=1`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/course-log?review=1`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/attendance?review=1`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/lecture-notes?review=1`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/coordinator/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                    {/* Assignments */}
                                                    <div className="mt-1">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'assignments')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span className="flex items-center">Assignments</span>
                                                            {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'assignments') && (
                                                            <div>
                                                                <Link
                                                                    to={`/coordinator/folder/${f.id}/assignments/task?review=1`}
                                                                    className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                >
                                                                    View Assignments
                                                                </Link>
                                                                {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                    <div key={assignment.id} className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                            className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                        >
                                                                            <span>Assignment {index + 1}</span>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/question-paper?review=1`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Question Paper
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/model-solution?review=1`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Model Solution
                                                                                </Link>
                                                                                <button
                                                                                    onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                    className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                >
                                                                                    <span>Records</span>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                </button>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                    <div>
                                                                                        <Link
                                                                                            to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/best?review=1`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Best Record
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/average?review=1`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Average Record
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/coordinator/folder/${f.id}/assignments/${assignment.id}/records/worst?review=1`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Worst Record
                                                                                        </Link>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* Quizzes */}
                                                    <div className="mt-1">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'quizzes')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span className="flex items-center">Quizzes</span>
                                                            {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'quizzes') && (
                                                            <div>
                                                                <Link
                                                                    to={`/coordinator/folder/${f.id}/quizzes?review=1`}
                                                                    className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/coordinator/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                >
                                                                    View Quizzes
                                                                </Link>
                                                                {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                    <div key={quiz.id} className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                            className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                        >
                                                                            <span>Quiz {index + 1}</span>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/question-paper?review=1`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Question Paper
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/model-solution?review=1`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Model Solution
                                                                                </Link>
                                                                                <button
                                                                                    onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                    className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                >
                                                                                    <span>Records</span>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                </button>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                    <div>
                                                                                        <Link
                                                                                            to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/best?review=1`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Best
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/average?review=1`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Average
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/coordinator/folder/${f.id}/quizzes/${quiz.id}/records/worst?review=1`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Worst
                                                                                        </Link>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* Midterm */}
                                                    <div className="mt-2">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'midterm')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span>Midterm</span>
                                                            {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'midterm') && (
                                                            <div>
                                                                <Link
                                                                    to={`/coordinator/folder/${f.id}/midterm/question-paper?review=1`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Question Paper
                                                                </Link>
                                                                <Link
                                                                    to={`/coordinator/folder/${f.id}/midterm/model-solution?review=1`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Model Solution
                                                                </Link>
                                                                <div className="mt-1">
                                                                    <button
                                                                        onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                        className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                    >
                                                                        <span>Records</span>
                                                                        {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                    </button>
                                                                    {isSectionOpen(f.id, 'midterm-records') && (
                                                                        <div className="ml-2">
                                                                            <Link
                                                                                to={`/coordinator/folder/${f.id}/midterm/records/best?review=1`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Best
                                                                            </Link>
                                                                            <Link
                                                                                to={`/coordinator/folder/${f.id}/midterm/records/average?review=1`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Average
                                                                            </Link>
                                                                            <Link
                                                                                to={`/coordinator/folder/${f.id}/midterm/records/worst?review=1`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Worst
                                                                            </Link>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* Final */}
                                                    <div className="mt-2">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'final')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span>Final</span>
                                                            {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'final') && (
                                                            <div>
                                                                <Link
                                                                    to={`/coordinator/folder/${f.id}/final/question-paper?review=1`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Question Paper
                                                                </Link>
                                                                <Link
                                                                    to={`/coordinator/folder/${f.id}/final/model-solution?review=1`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Model Solution
                                                                </Link>
                                                                <div className="mt-1">
                                                                    <button
                                                                        onClick={() => toggleSection(f.id, 'final-records')}
                                                                        className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                    >
                                                                        <span>Records</span>
                                                                        {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                    </button>
                                                                    {isSectionOpen(f.id, 'final-records') && (
                                                                        <div className="ml-2">
                                                                            <Link
                                                                                to={`/coordinator/folder/${f.id}/final/records/best?review=1`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Best
                                                                            </Link>
                                                                            <Link
                                                                                to={`/coordinator/folder/${f.id}/final/records/average?review=1`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Average
                                                                            </Link>
                                                                            <Link
                                                                                to={`/coordinator/folder/${f.id}/final/records/worst?review=1`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/coordinator/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Worst
                                                                            </Link>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>

                                                        )}
                                                    </div>
                                                    {/* Submit Folder removed for review/decision context (coordinator shouldn't submit here) */}
                                                    <Link to={`/coordinator/folder/${f.id}/report?review=1`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/project-report?review=1`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/course-result?review=1`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/folder-review-report?review=1`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                    <Link to={`/coordinator/folder/${f.id}/clo-assessment?review=1`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                    {/* Folder Decision */}
                                                    <Link to={`/coordinator/folder/${f.id}/decision`} className="flex items-center px-6 py-1 mt-1 text-sm text-white/80 hover:text-white bg-indigo-700/30 rounded"><FileText className="w-4 h-4 mr-2" />Folder Decision</Link>
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>


                        )}

                        {/* Accepted Folder */}

                        <Link
                            to="/coordinator/accepted-folder"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/coordinator/accepted-folder') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FileCheck className="w-5 h-5 mr-3" />Accepted Folders</div>
                        </Link>

                        {/* Notifications */}
                        <Link
                            to="/coordinator/notifications"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/coordinator/notifications') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Bell className="w-5 h-5 mr-3" />Notifications</div>
                        </Link>

                        {/* Logout */}
                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/80 hover:bg-sidebar-hover hover:text-white"
                        >
                            <div className="flex items-center"><LogOut className="w-5 h-5 mr-3" />Log Out</div>
                        </button>
                    </div>
                ) : actualRole === 'audit' ? (
                    // Audit Member: Sidebar similar to coordinator with folder tree structure
                    <div>
                        {/* Profile & Dashboard */}
                        <Link
                            to="/audit-member/profile"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/audit-member/profile') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><User className="w-5 h-5 mr-3" />My Profile</div>
                        </Link>
                        <Link
                            to="/audit-member/dashboard"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/audit-member/dashboard') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Home className="w-5 h-5 mr-3" />Dashboard</div>
                        </Link>

                        {/* Assigned Folders (with folder tree) */}
                        <button
                            onClick={() => setMyCoursesOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><FolderOpen className="w-5 h-5 mr-3" />Folders</div>
                            <div className="flex items-center gap-3">
                                {myCoursesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </div>
                        </button>

                        {myCoursesOpen && (
                            <div className="pl-4">
                                {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                {!loadingFolders && (groups.pending.length + groups.completed.length) === 0 && (
                                    <div className="px-6 py-2 text-xs text-white/60">No assigned folders</div>
                                )}
                                {groups.pending.map((f: any) => (
                                    <div key={f.id}>
                                        <button
                                            onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                            className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                        >
                                            <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                            {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                        </button>
                                        {openFolderIds[f.id] && (
                                            <div className="ml-6 mb-2">
                                                <Link to={`/audit-member/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                <Link to={`/audit-member/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                <Link to={`/audit-member/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                <Link to={`/audit-member/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                <Link to={`/audit-member/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                {/* Assignments */}
                                                <div className="mt-1">
                                                    <button
                                                        onClick={() => toggleSection(f.id, 'assignments')}
                                                        className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                    >
                                                        <span className="flex items-center">Assignments</span>
                                                        {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                    {isSectionOpen(f.id, 'assignments') && (
                                                        <div>
                                                            <Link
                                                                to={`/audit-member/folder/${f.id}/assignments/task`}
                                                                className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/audit-member/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                            >
                                                                View Assignments
                                                            </Link>
                                                            {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                <div key={assignment.id} className="mt-1">
                                                                    <button
                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                        className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                    >
                                                                        <span>Assignment {index + 1}</span>
                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                    </button>
                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                        <div className="ml-2">
                                                                            <Link
                                                                                to={`/audit-member/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                            >
                                                                                Question Paper
                                                                            </Link>
                                                                            <Link
                                                                                to={`/audit-member/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                            >
                                                                                Model Solution
                                                                            </Link>
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Records</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                <div>
                                                                                    <Link
                                                                                        to={`/audit-member/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                        className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                    >
                                                                                        Best Record
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/audit-member/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                        className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                    >
                                                                                        Average Record
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/audit-member/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                        className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                    >
                                                                                        Worst Record
                                                                                    </Link>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                {/* Quizzes */}
                                                <div className="mt-1">
                                                    <button
                                                        onClick={() => toggleSection(f.id, 'quizzes')}
                                                        className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                    >
                                                        <span className="flex items-center">Quizzes</span>
                                                        {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                    {isSectionOpen(f.id, 'quizzes') && (
                                                        <div>
                                                            <Link
                                                                to={`/audit-member/folder/${f.id}/quizzes`}
                                                                className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/audit-member/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                            >
                                                                View Quizzes
                                                            </Link>
                                                            {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                <div key={quiz.id} className="mt-1">
                                                                    <button
                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                        className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                    >
                                                                        <span>Quiz {index + 1}</span>
                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                    </button>
                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                        <div className="ml-2">
                                                                            <Link
                                                                                to={`/audit-member/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                            >
                                                                                Question Paper
                                                                            </Link>
                                                                            <Link
                                                                                to={`/audit-member/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                            >
                                                                                Model Solution
                                                                            </Link>
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Records</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                <div>
                                                                                    <Link
                                                                                        to={`/audit-member/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                        className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                    >
                                                                                        Best Record
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/audit-member/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                        className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                    >
                                                                                        Average Record
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/audit-member/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                        className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                    >
                                                                                        Worst Record
                                                                                    </Link>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                {/* Midterm */}
                                                <div className="mt-2">
                                                    <button
                                                        onClick={() => toggleSection(f.id, 'midterm')}
                                                        className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                    >
                                                        <span>Midterm</span>
                                                        {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                    {isSectionOpen(f.id, 'midterm') && (
                                                        <div>
                                                            <Link
                                                                to={`/audit-member/folder/${f.id}/midterm/question-paper`}
                                                                className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                            >
                                                                Question Paper
                                                            </Link>
                                                            <Link
                                                                to={`/audit-member/folder/${f.id}/midterm/model-solution`}
                                                                className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                            >
                                                                Model Solution
                                                            </Link>
                                                            <div className="mt-1">
                                                                <button
                                                                    onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                    className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                >
                                                                    <span>Records</span>
                                                                    {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                </button>
                                                                {isSectionOpen(f.id, 'midterm-records') && (
                                                                    <div className="ml-2">
                                                                        <Link
                                                                            to={`/audit-member/folder/${f.id}/midterm/records/best`}
                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                        >
                                                                            Best
                                                                        </Link>
                                                                        <Link
                                                                            to={`/audit-member/folder/${f.id}/midterm/records/average`}
                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                        >
                                                                            Average
                                                                        </Link>
                                                                        <Link
                                                                            to={`/audit-member/folder/${f.id}/midterm/records/worst`}
                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                        >
                                                                            Worst
                                                                        </Link>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                {/* Final */}
                                                <div className="mt-2">
                                                    <button
                                                        onClick={() => toggleSection(f.id, 'final')}
                                                        className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                    >
                                                        <span>Final</span>
                                                        {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                    {isSectionOpen(f.id, 'final') && (
                                                        <div>
                                                            <Link
                                                                to={`/audit-member/folder/${f.id}/final/question-paper`}
                                                                className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                            >
                                                                Question Paper
                                                            </Link>
                                                            <Link
                                                                to={`/audit-member/folder/${f.id}/final/model-solution`}
                                                                className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                            >
                                                                Model Solution
                                                            </Link>
                                                            <div className="mt-1">
                                                                <button
                                                                    onClick={() => toggleSection(f.id, 'final-records')}
                                                                    className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                >
                                                                    <span>Records</span>
                                                                    {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                </button>
                                                                {isSectionOpen(f.id, 'final-records') && (
                                                                    <div className="ml-2">
                                                                        <Link
                                                                            to={`/audit-member/folder/${f.id}/final/records/best`}
                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                        >
                                                                            Best
                                                                        </Link>
                                                                        <Link
                                                                            to={`/audit-member/folder/${f.id}/final/records/average`}
                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                        >
                                                                            Average
                                                                        </Link>
                                                                        <Link
                                                                            to={`/audit-member/folder/${f.id}/final/records/worst`}
                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/audit-member/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                        >
                                                                            Worst
                                                                        </Link>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                {/* New Sections */}
                                                <Link to={`/audit-member/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                <Link to={`/audit-member/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                <Link to={`/audit-member/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                <Link to={`/audit-member/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                <Link to={`/audit-member/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>

                                                {/* Course Feedback (Ratings) - Highlighted */}
                                                <Link to={`/audit-member/folders/${f.id}/review`} className="flex items-center px-6 py-1 mt-1 text-sm text-white/80 hover:text-white bg-indigo-700/30 rounded"><Star className="w-4 h-4 mr-2" />Course Feedback</Link>
                                            </div>
                                        )}
                                    </div>
                                ))}
                                {groups.completed.length > 0 && (
                                    <>
                                        <div className="mt-2 px-6 py-1 text-xs text-white/70">Completed</div>
                                        {groups.completed.map((f: any) => (
                                            <div key={`completed-${f.id}`}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        <Link to={`/audit-member/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/audit-member/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/audit-member/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/audit-member/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>

                                                        {/* New Sections */}
                                                        <Link to={`/audit-member/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/audit-member/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/audit-member/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/audit-member/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Review Report</Link>
                                                        <Link to={`/audit-member/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </>
                                )}
                            </div>
                        )}

                        {/* Audit Reports */}
                        <Link
                            to="/audit-member/reports"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/audit-member/reports') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FileCheck className="w-5 h-5 mr-3" />Audit Reports</div>
                        </Link>

                        {/* Notifications */}
                        <Link
                            to="/audit-member/notifications"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/audit-member/notifications') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Bell className="w-5 h-5 mr-3" />Notifications</div>
                        </Link>

                        {/* Logout */}
                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/80 hover:bg-sidebar-hover hover:text-white"
                        >
                            <div className="flex items-center"><LogOut className="w-5 h-5 mr-3" />Log Out</div>
                        </button>
                    </div>
                ) : actualRole === 'convener' ? (
                    // Convener: Teaching folders tree + convener-specific links
                    <div>
                        {/* Profile & Dashboard */}
                        <Link
                            to="/convener/profile"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/profile') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><User className="w-5 h-5 mr-3" />My Profile</div>
                        </Link>
                        <Link
                            to="/convener/dashboard"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/dashboard') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Home className="w-5 h-5 mr-3" />Dashboard</div>
                        </Link>

                        {/* My Courses (teaching as convener) */}
                        <button
                            onClick={() => setMyCoursesOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><BookOpen className="w-5 h-5 mr-3" />My Courses</div>
                            {myCoursesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>

                        {myCoursesOpen && (
                            <div className="pl-4">
                                {/* Completed Folder */}
                                <button
                                    onClick={() => setCompletedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><Check className="w-4 h-4 mr-3" />Completed Folder</div>
                                    {completedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {completedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                        {!loadingFolders && groups.completed.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No completed folders</div>
                                        )}
                                        {groups.completed.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        <Link to={`/convener/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/convener/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/convener/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/convener/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Assignments
                                                                    </Link>
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Quizzes */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/convener/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Quizzes
                                                                    </Link>
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Midterm */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Final */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New sections for Completed folders (convener) */}
                                                        <Link to={`/convener/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/convener/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Pending Folder */}
                                <button
                                    onClick={() => setPendingOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><AlertCircle className="w-4 h-4 mr-3" />Pending Folder</div>
                                    {pendingOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {pendingOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                        {!loadingFolders && groups.pending.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No pending folders</div>
                                        )}
                                        {groups.pending.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {(f.status === 'REJECTED_COORDINATOR' || f.status === 'REJECTED_BY_CONVENER' || f.status === 'REJECTED_BY_HOD') && (
                                                            <Link
                                                                to={`/convener/folder/${f.id}/feedback`}
                                                                className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/feedback`) ? 'text-white font-semibold bg-red-600/30' : 'text-red-200 bg-red-600/20'}`}
                                                            >
                                                                <AlertCircle className="w-4 h-4 mr-2 animate-pulse" />
                                                                Feedback
                                                            </Link>
                                                        )}
                                                        <Link to={`/convener/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>

                                                        <Link to={`/convener/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/convener/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/convener/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/convener/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Assignments
                                                                    </Link>
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Quizzes */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/convener/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Quizzes
                                                                    </Link>
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Midterm */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Final */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New sections for Submitted folders (convener) */}
                                                        <Link to={`/convener/folder/${f.id}/report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/project-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/project-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-result`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-result`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/convener/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/clo-assessment`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/clo-assessment`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                        {/* Pending-specific: convener should be able to submit from pending folders */}
                                                        <Link to={`/convener/folder/${f.id}/submit`} className="flex items-center px-6 py-1 mt-2 text-sm text-white/80 hover:text-white"><Send className="w-4 h-4 mr-2" />Submit Folder</Link>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Submitted Folder */}
                                <button
                                    onClick={() => setSubmittedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><FileCheck className="w-4 h-4 mr-3" />Submitted Folder</div>
                                    {submittedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {submittedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && <div className="px-6 py-2 text-xs text-white/60">Loading…</div>}
                                        {!loadingFolders && groups.submitted.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No submitted folders</div>
                                        )}
                                        {groups.submitted.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        <Link to={`/convener/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/convener/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/convener/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/convener/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Assignments
                                                                    </Link>
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Quizzes */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/convener/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        View Quizzes
                                                                    </Link>
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/convener/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/convener/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Midterm */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Final */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/convener/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/convener/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/convener/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New sections for Pending folders (convener) */}
                                                        <Link to={`/convener/folder/${f.id}/report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/project-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/project-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/course-result`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/course-result`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/convener/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/convener/folder/${f.id}/clo-assessment`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/convener/folder/${f.id}/clo-assessment`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                        <div className="px-6 py-1 text-xs text-white/60">Status: {f.status_display || f.status}</div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Convener-specific links */}
                        <Link
                            to="/convener/audit-members"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/audit-members') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Users className="w-5 h-5 mr-3" />Audit Members</div>
                        </Link>
                        <Link
                            to="/convener/assign-courses"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/assign-courses') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FolderKanban className="w-5 h-5 mr-3" />Assign Folders</div>
                        </Link>
                        <Link
                            to="/convener/review-audits"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/review-audits') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FileCheck className="w-5 h-5 mr-3" />Review Audits</div>
                        </Link>
                        {/* Accepted Folders */}
                        <Link
                            to="/convener/accepted-folder"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/accepted-folder') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FileCheck className="w-5 h-5 mr-3" />Accepted Folders</div>
                        </Link>

                        <Link
                            to="/convener/notifications"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/convener/notifications') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Bell className="w-5 h-5 mr-3" />Notifications</div>
                        </Link>

                        {/* Logout */}
                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/80 hover:bg-sidebar-hover hover:text-white"
                        >
                            <div className="flex items-center"><LogOut className="w-5 h-5 mr-3" />Log Out</div>
                        </button>
                    </div>
                ) : actualRole === 'hod' ? (
                    // HOD: Department-level view (My Courses + Review + Approvals)
                    <div>
                        {/* Profile & Dashboard */}
                        <Link
                            to="/hod/profile"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/hod/profile') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><User className="w-5 h-5 mr-3" />My Profile</div>
                        </Link>
                        <Link
                            to="/hod/dashboard"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/hod/dashboard') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Home className="w-5 h-5 mr-3" />Dashboard</div>
                        </Link>

                        {/* My Courses (department) */}
                        <button
                            onClick={() => setMyCoursesOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><BookOpen className="w-5 h-5 mr-3" />My Courses</div>
                            {myCoursesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>

                        {myCoursesOpen && (
                            <div className="pl-4">
                                {/* Completed Folder group */}
                                <button
                                    onClick={() => setCompletedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><Check className="w-4 h-4 mr-3" />Completed Folder</div>
                                    {completedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {completedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && (
                                            <div className="px-6 py-2 text-xs text-white/60">Loading…</div>
                                        )}
                                        {!loadingFolders && groups.completed.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No completed folders</div>
                                        )}
                                        {groups.completed.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {/* Read-only minimal view for completed/submitted folders */}
                                                        <Link to={`/hod/folder/${f.id}/title-page`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-outline`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-log`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/hod/folder/${f.id}/attendance`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/hod/folder/${f.id}/lecture-notes`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Assignments
                                                                    </Link>
                                                                    {/* Dynamic Assignment List */}
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Quizzes
                                                                    </Link>
                                                                    {/* Dynamic Quiz List */}
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections */}
                                                        <Link to={`/hod/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/hod/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>


                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Pending Folder group */}
                                <button
                                    onClick={() => setPendingOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><AlertCircle className="w-4 h-4 mr-3" />Pending Folder</div>
                                    {pendingOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {pendingOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && (
                                            <div className="px-6 py-2 text-xs text-white/60">Loading…</div>
                                        )}
                                        {!loadingFolders && groups.pending.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No pending folders</div>
                                        )}
                                        {groups.pending.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">

                                                        {/* Primary components */}

                                                        {/* Coordinator Feedback - Show only if rejected */}
                                                        {(f.status === 'REJECTED_COORDINATOR' || f.status === 'REJECTED_BY_CONVENER' || f.status === 'REJECTED_BY_HOD') && (
                                                            <Link
                                                                to={`/hod/folder/${f.id}/feedback`}
                                                                className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/feedback`) ? 'text-white font-semibold bg-red-600/30' : 'text-red-200 bg-red-600/20'}`}
                                                            >
                                                                <AlertCircle className="w-4 h-4 mr-2 animate-pulse" />
                                                                Feedback
                                                            </Link>
                                                        )}

                                                        <Link to={`/hod/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>

                                                        <Link to={`/hod/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/hod/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/hod/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                        {/* Assignments (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Assignments
                                                                    </Link>
                                                                    {/* Dynamic Assignment List */}
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/faculty/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Quizzes
                                                                    </Link>
                                                                    {/* Dynamic Quiz List */}
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections: Project Report, Course Result, CLO Assessment */}
                                                        <Link to={`/hod/folder/${f.id}/report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/project-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/project-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-result`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/course-result`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/hod/folder/${f.id}/folder-review-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/clo-assessment`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/clo-assessment`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>

                                                        {/* Submit Folder - Always Last */}
                                                        <Link to={`/hod/folder/${f.id}/submit`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/submit`) ? 'text-white font-semibold' : 'text-white/80'}`}><Send className="w-4 h-4 mr-2" />Submit Folder</Link>

                                                        {/* Submit Folder */}


                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Submitted Folder group */}
                                <button
                                    onClick={() => setCompletedOpen((v) => !v)}
                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/80 hover:text-white"
                                >
                                    <div className="flex items-center"><Check className="w-4 h-4 mr-3" />Completed Folder</div>
                                    {completedOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                                {completedOpen && (
                                    <div className="ml-6">
                                        {loadingFolders && (
                                            <div className="px-6 py-2 text-xs text-white/60">Loading…</div>
                                        )}
                                        {!loadingFolders && groups.completed.length === 0 && (
                                            <div className="px-6 py-2 text-xs text-white/60">No completed folders</div>
                                        )}
                                        {groups.completed.map((f) => (
                                            <div key={f.id}>
                                                <button
                                                    onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                    className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                                >
                                                    <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                    {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                                {openFolderIds[f.id] && (
                                                    <div className="ml-6 mb-2">
                                                        {/* Read-only minimal view for completed/submitted folders */}
                                                        <Link to={`/hod/folder/${f.id}/title-page`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-outline`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-log`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                        <Link to={`/hod/folder/${f.id}/attendance`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                        <Link to={`/hod/folder/${f.id}/lecture-notes`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>

                                                        {/* Assignments (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'assignments')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Assignments</span>
                                                                {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'assignments') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/assignments/task`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Assignments
                                                                    </Link>
                                                                    {/* Dynamic Assignment List */}
                                                                    {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                        <div key={assignment.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Assignment {index + 1}</span>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average Record
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst Record
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Quizzes (collapsible) */}
                                                        <div className="mt-1">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'quizzes')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span className="flex items-center">Quizzes</span>
                                                                {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'quizzes') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/quizzes`}
                                                                        className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                    >
                                                                        Manage Quizzes
                                                                    </Link>
                                                                    {/* Dynamic Quiz List */}
                                                                    {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                        <div key={quiz.id} className="mt-1">
                                                                            <button
                                                                                onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                                className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                            >
                                                                                <span>Quiz {index + 1}</span>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                            </button>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                                <div className="ml-2">
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Question Paper
                                                                                    </Link>
                                                                                    <Link
                                                                                        to={`/hod/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                        className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                    >
                                                                                        Model Solution
                                                                                    </Link>
                                                                                    <button
                                                                                        onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                        className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                    >
                                                                                        <span>Records</span>
                                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                    </button>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                        <div>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Best
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Average
                                                                                            </Link>
                                                                                            <Link
                                                                                                to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                            >
                                                                                                Worst
                                                                                            </Link>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Midterm (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'midterm')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Midterm</span>
                                                                {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'midterm') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/midterm/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/midterm/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'midterm-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/midterm/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        {/* Final (collapsible) */}
                                                        <div className="mt-2">
                                                            <button
                                                                onClick={() => toggleSection(f.id, 'final')}
                                                                className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                            >
                                                                <span>Final</span>
                                                                {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                            {isSectionOpen(f.id, 'final') && (
                                                                <div>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/final/question-paper`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Question Paper
                                                                    </Link>
                                                                    <Link
                                                                        to={`/hod/folder/${f.id}/final/model-solution`}
                                                                        className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                    >
                                                                        Model Solution
                                                                    </Link>

                                                                    {/* Records submenu */}
                                                                    <div className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, 'final-records')}
                                                                            className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                        >
                                                                            <span>Records</span>
                                                                            {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, 'final-records') && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/best`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Best
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/average`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Average
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/final/records/worst`}
                                                                                    className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                >
                                                                                    Worst
                                                                                </Link>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* New Sections */}
                                                        <Link to={`/hod/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                        <Link to={`/hod/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                        <Link to={`/hod/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                        <div className="px-6 py-1 text-xs text-white/60">Status: {f.status_display || f.status}</div>


                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}



                        {/* Review Folders */}
                        <button
                            onClick={() => setReviewOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-6 py-3 mt-2 text-sm transition-colors text-white/90 hover:bg-sidebar-hover"
                        >
                            <div className="flex items-center"><FolderKanban className="w-5 h-5 mr-3" />Review Folders</div>
                            {reviewOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                        {reviewOpen && (
                            <div className="pl-4">
                                {reviewFolders.length === 0 ? (
                                    <div className="px-6 py-2 text-xs text-white/60">No folders awaiting your review</div>
                                ) : (
                                    reviewFolders.map((f: any) => (
                                        <div key={f.id}>
                                            <button
                                                onClick={() => setOpenFolderIds((m) => ({ ...m, [f.id]: !m[f.id] }))}
                                                className="w-full flex items-center justify-between px-6 py-2 text-sm text-white/90 hover:text-white"
                                            >
                                                <div className="flex items-center"><FolderIcon className="w-4 h-4 mr-3" />{f.course_details?.title || f.course?.title || f.course_title || 'Folder'}</div>
                                                {openFolderIds[f.id] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                            </button>
                                            {openFolderIds[f.id] && (
                                                <div className="ml-6 mb-2">
                                                    <Link to={`/hod/folder/${f.id}/title-page`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/title-page`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Title Page</Link>
                                                    <Link to={`/hod/folder/${f.id}/course-outline`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/course-outline`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Outline</Link>
                                                    <Link to={`/hod/folder/${f.id}/course-log`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/course-log`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Log</Link>
                                                    <Link to={`/hod/folder/${f.id}/attendance`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/attendance`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Attendance</Link>
                                                    <Link to={`/hod/folder/${f.id}/lecture-notes`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/lecture-notes`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Lecture Notes</Link>
                                                    {/* Assignments */}
                                                    <div className="mt-1">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'assignments')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span className="flex items-center">Assignments</span>
                                                            {isSectionOpen(f.id, 'assignments') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'assignments') && (
                                                            <div>
                                                                <Link
                                                                    to={`/hod/folder/${f.id}/assignments/task`}
                                                                    className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/assignments/task` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                >
                                                                    View Assignments
                                                                </Link>
                                                                {folderAssignments[f.id]?.map((assignment: any, index: number) => (
                                                                    <div key={assignment.id} className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, `assignment-${assignment.id}`)}
                                                                            className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                        >
                                                                            <span>Assignment {index + 1}</span>
                                                                            {isSectionOpen(f.id, `assignment-${assignment.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, `assignment-${assignment.id}`) && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/assignments/${assignment.id}/question-paper`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/question-paper`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Question Paper
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/assignments/${assignment.id}/model-solution`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/model-solution`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Model Solution
                                                                                </Link>
                                                                                <button
                                                                                    onClick={() => toggleSection(f.id, `assignment-${assignment.id}-records`)}
                                                                                    className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                >
                                                                                    <span>Records</span>
                                                                                    {isSectionOpen(f.id, `assignment-${assignment.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                </button>
                                                                                {isSectionOpen(f.id, `assignment-${assignment.id}-records`) && (
                                                                                    <div>
                                                                                        <Link
                                                                                            to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/best`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/best`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Best Record
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/average`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/average`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Average Record
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/hod/folder/${f.id}/assignments/${assignment.id}/records/worst`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/assignments/${assignment.id}/records/worst`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Worst Record
                                                                                        </Link>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* Quizzes */}
                                                    <div className="mt-1">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'quizzes')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span className="flex items-center">Quizzes</span>
                                                            {isSectionOpen(f.id, 'quizzes') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'quizzes') && (
                                                            <div>
                                                                <Link
                                                                    to={`/hod/folder/${f.id}/quizzes`}
                                                                    className={`flex items-center px-8 py-1 text-sm hover:text-white ${location.pathname === `/hod/folder/${f.id}/quizzes` ? 'text-white font-semibold' : 'text-white/80'}`}
                                                                >
                                                                    View Quizzes
                                                                </Link>
                                                                {folderQuizzes[f.id]?.map((quiz: any, index: number) => (
                                                                    <div key={quiz.id} className="mt-1">
                                                                        <button
                                                                            onClick={() => toggleSection(f.id, `quiz-${quiz.id}`)}
                                                                            className="w-full text-left px-8 py-1 text-sm text-white/90 hover:text-white flex items-center justify-between"
                                                                        >
                                                                            <span>Quiz {index + 1}</span>
                                                                            {isSectionOpen(f.id, `quiz-${quiz.id}`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                        </button>
                                                                        {isSectionOpen(f.id, `quiz-${quiz.id}`) && (
                                                                            <div className="ml-2">
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/quizzes/${quiz.id}/question-paper`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/question-paper`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Question Paper
                                                                                </Link>
                                                                                <Link
                                                                                    to={`/hod/folder/${f.id}/quizzes/${quiz.id}/model-solution`}
                                                                                    className={`block px-10 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/model-solution`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/70'}`}
                                                                                >
                                                                                    Model Solution
                                                                                </Link>
                                                                                <button
                                                                                    onClick={() => toggleSection(f.id, `quiz-${quiz.id}-records`)}
                                                                                    className="w-full text-left px-10 py-1 text-xs text-white/70 hover:text-white flex items-center justify-between"
                                                                                >
                                                                                    <span>Records</span>
                                                                                    {isSectionOpen(f.id, `quiz-${quiz.id}-records`) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                                </button>
                                                                                {isSectionOpen(f.id, `quiz-${quiz.id}-records`) && (
                                                                                    <div>
                                                                                        <Link
                                                                                            to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/best`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/best`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Best
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/average`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/average`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Average
                                                                                        </Link>
                                                                                        <Link
                                                                                            to={`/hod/folder/${f.id}/quizzes/${quiz.id}/records/worst`}
                                                                                            className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes(`/quizzes/${quiz.id}/records/worst`) && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                                        >
                                                                                            Worst
                                                                                        </Link>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* Midterm */}
                                                    <div className="mt-2">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'midterm')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span>Midterm</span>
                                                            {isSectionOpen(f.id, 'midterm') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'midterm') && (
                                                            <div>
                                                                <Link
                                                                    to={`/hod/folder/${f.id}/midterm/question-paper`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/question-paper') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Question Paper
                                                                </Link>
                                                                <Link
                                                                    to={`/hod/folder/${f.id}/midterm/model-solution`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/model-solution') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Model Solution
                                                                </Link>
                                                                <div className="mt-1">
                                                                    <button
                                                                        onClick={() => toggleSection(f.id, 'midterm-records')}
                                                                        className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                    >
                                                                        <span>Records</span>
                                                                        {isSectionOpen(f.id, 'midterm-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                    </button>
                                                                    {isSectionOpen(f.id, 'midterm-records') && (
                                                                        <div className="ml-2">
                                                                            <Link
                                                                                to={`/hod/folder/${f.id}/midterm/records/best`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/best') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Best
                                                                            </Link>
                                                                            <Link
                                                                                to={`/hod/folder/${f.id}/midterm/records/average`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/average') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Average
                                                                            </Link>
                                                                            <Link
                                                                                to={`/hod/folder/${f.id}/midterm/records/worst`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/midterm/records/worst') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Worst
                                                                            </Link>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {/* Final */}
                                                    <div className="mt-2">
                                                        <button
                                                            onClick={() => toggleSection(f.id, 'final')}
                                                            className="w-full flex items-center justify-between px-6 py-1 text-sm text-white/90 hover:text-white"
                                                        >
                                                            <span>Final</span>
                                                            {isSectionOpen(f.id, 'final') ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                        {isSectionOpen(f.id, 'final') && (
                                                            <div>
                                                                <Link
                                                                    to={`/hod/folder/${f.id}/final/question-paper`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/question-paper') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Question Paper
                                                                </Link>
                                                                <Link
                                                                    to={`/hod/folder/${f.id}/final/model-solution`}
                                                                    className={`block px-8 py-1 text-xs hover:text-white ${location.pathname.includes('/final/model-solution') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                >
                                                                    Model Solution
                                                                </Link>
                                                                <div className="mt-1">
                                                                    <button
                                                                        onClick={() => toggleSection(f.id, 'final-records')}
                                                                        className="w-full flex items-center justify-between px-8 py-1 text-xs text-white/80 hover:text-white"
                                                                    >
                                                                        <span>Records</span>
                                                                        {isSectionOpen(f.id, 'final-records') ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                    </button>
                                                                    {isSectionOpen(f.id, 'final-records') && (
                                                                        <div className="ml-2">
                                                                            <Link
                                                                                to={`/hod/folder/${f.id}/final/records/best`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/best') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Best
                                                                            </Link>
                                                                            <Link
                                                                                to={`/hod/folder/${f.id}/final/records/average`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/average') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Average
                                                                            </Link>
                                                                            <Link
                                                                                to={`/hod/folder/${f.id}/final/records/worst`}
                                                                                className={`block px-12 py-1 text-xs hover:text-white ${location.pathname.includes('/final/records/worst') && location.pathname.includes(`/hod/folder/${f.id}`) ? 'text-white font-semibold' : 'text-white/60'}`}
                                                                            >
                                                                                Worst
                                                                            </Link>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                    <Link to={`/hod/folder/${f.id}/report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Folder Report</Link>
                                                    <Link to={`/hod/folder/${f.id}/project-report`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Project Report</Link>
                                                    <Link to={`/hod/folder/${f.id}/course-result`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />Course Result</Link>
                                                    <Link to={`/hod/folder/${f.id}/folder-review-report`} className={`flex items-center px-6 py-1 text-sm hover:text-white ${location.pathname.includes(`/hod/folder/${f.id}/folder-review-report`) ? 'text-white font-semibold' : 'text-white/80'}`}><FileText className="w-4 h-4 mr-2" />Course Review Report</Link>
                                                    <Link to={`/hod/folder/${f.id}/clo-assessment`} className="flex items-center px-6 py-1 text-sm text-white/80 hover:text-white"><FileText className="w-4 h-4 mr-2" />CLO Assessment</Link>
                                                    <Link to={`/hod/folder/${f.id}/decision`} className="flex items-center px-6 py-1 mt-2 text-sm text-white/80 hover:text-white bg-indigo-700/30 rounded"><FileText className="w-4 h-4 mr-2" />Folder Decision</Link>
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}



                        {/* Role Requests (HOD) */}
                        <Link
                            to="/hod/role-requests"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/hod/role-requests') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Users className="w-5 h-5 mr-3" />Role Requests</div>
                        </Link>


                        {/* Accepted Folder */}

                        <Link
                            to="/hod/accepted-folder"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/hod/accepted-folder') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><FileCheck className="w-5 h-5 mr-3" />Accepted Folders</div>
                        </Link>

                        {/* Notifications */}
                        <Link
                            to="/hod/notifications"
                            className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive('/hod/notifications') ? 'bg-coral text-white' : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                }`}
                        >
                            <div className="flex items-center"><Bell className="w-5 h-5 mr-3" />Notifications</div>
                        </Link>

                        {/* Logout */}
                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/80 hover:bg-sidebar-hover hover:text-white"
                        >
                            <div className="flex items-center"><LogOut className="w-5 h-5 mr-3" />Log Out</div>
                        </button>
                    </div>
                ) : (
                    /* Default sidebar for other roles (existing static menu) */
                    <>
                        {menuItems.map((item, index) => {
                            const Icon = item.icon;
                            const showSubmenu = 'hasSubmenu' in item && item.hasSubmenu;
                            const isLogout = item.path === '/logout';

                            if (isLogout) {
                                return (
                                    <button
                                        key={index}
                                        onClick={handleLogout}
                                        className="w-full flex items-center justify-between px-6 py-3 text-sm transition-colors text-white/80 hover:bg-sidebar-hover hover:text-white"
                                    >
                                        <div className="flex items-center">
                                            <Icon className="w-5 h-5 mr-3" />
                                            <span>{item.label}</span>
                                        </div>
                                    </button>
                                );
                            }

                            return (
                                <Link
                                    key={index}
                                    to={item.path}
                                    className={`flex items-center justify-between px-6 py-3 text-sm transition-colors ${isActive(item.path)
                                        ? 'bg-coral text-white'
                                        : 'text-white/80 hover:bg-sidebar-hover hover:text-white'
                                        }`}
                                >
                                    <div className="flex items-center">
                                        <Icon className="w-5 h-5 mr-3" />
                                        <span className={showSubmenu ? 'underline' : ''}>{item.label}</span>
                                    </div>
                                    {showSubmenu && (
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                        </svg>
                                    )}
                                </Link>
                            );
                        })}
                    </>
                )}
            </nav>
        </div>
    );
};



