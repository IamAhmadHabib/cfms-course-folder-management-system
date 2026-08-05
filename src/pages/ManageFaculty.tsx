import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { Button } from '../components/common/Button';
import { facultyAPI, departmentsAPI, programsAPI, roleRequestsAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';

interface Faculty {
  id: number;
  user_id?: number;
  full_name: string;
  email: string;
  phone?: string;
  role: string;
  cnic?: string;
  designation: string;
  department: number;
  department_name?: string;
  program?: number;
  program_name?: string;
}

interface Department {
  id: number;
  name: string;
  short_code: string;
}

interface Program {
  id: number;
  title: string;
  short_code: string;
}

export const ManageFaculty: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [pendingRequestsMap, setPendingRequestsMap] = useState<Record<number, any>>({});

  useEffect(() => {
    fetchFaculty();
    fetchDepartments();
    fetchPrograms();
    fetchPendingRoleRequests();
    // Listen for role request updates so pending state is refreshed (approve/reject/delete)
    const handler = (e: any) => {
      fetchPendingRoleRequests();
      fetchFaculty();
    };
    window.addEventListener('roleRequestUpdated', handler as EventListener);
    return () => window.removeEventListener('roleRequestUpdated', handler as EventListener);
  }, []);

  const fetchFaculty = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // If not admin, only show the logged-in user's profile
      const response = user?.role === 'ADMIN' 
        ? await facultyAPI.getAll()
        : await facultyAPI.getMyProfile();
      
      console.log('Faculty response:', response);
      
      // Handle both array and paginated response
      let facultyData: any[] = [];
      
      if (user?.role === 'ADMIN') {
        // Admin gets list of all faculty
        facultyData = Array.isArray(response.data) ? response.data : response.data.results || [];
      } else {
        // Non-admin gets single profile object, convert to array
        facultyData = [response.data];
      }
      
      // Map the data to extract user details from nested user_details
      facultyData = facultyData.map((f: any) => ({
        id: f.id, // Numeric PK used for operations (edit/delete)
        user_id: f.user_details?.id || null,
        faculty_id: f.faculty_id,
        full_name: f.user_details?.full_name || 'N/A',
        email: f.user_details?.email || 'N/A',
        phone: f.phone || '',
        cnic: f.user_details?.cnic || '',
        role: f.user_details?.role || 'FACULTY',
        designation: f.designation,
        department: f.department || f.department_details?.department_id,
        program: f.program || f.program_details?.program_id,
      }));
      
      setFaculty(facultyData);
    } catch (err: any) {
      console.error('Error fetching faculty:', err);
      setError('Failed to load faculty. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDepartments = async () => {
    try {
      const response = await departmentsAPI.getAll();
      const data = Array.isArray(response.data) ? response.data : response.data.results || [];
      setDepartments(data);
    } catch (err: any) {
      console.error('Error fetching departments:', err);
    }
  };

  const fetchPrograms = async () => {
    try {
      const response = await programsAPI.getAll();
      const data = Array.isArray(response.data) ? response.data : response.data.results || [];
      setPrograms(data);
    } catch (err: any) {
      console.error('Error fetching programs:', err);
    }
  };

  const fetchPendingRoleRequests = async () => {
    try {
      const resp = await roleRequestsAPI.getAll({ status: 'PENDING' });
      const data = Array.isArray(resp.data) ? resp.data : resp.data.results || [];
      const map: Record<number, any> = {};
      data.forEach((r: any) => {
        if (r.target_user) {
          map[r.target_user] = r;
        }
      });
      setPendingRequestsMap(map);
    } catch (err) {
      setPendingRequestsMap({});
    }
  };

  const getDepartmentName = (departmentId: number): string => {
    const dept = departments.find(d => d.id === departmentId);
    return dept ? dept.name : 'Unknown';
  };

  const getProgramName = (programId?: number): string => {
    if (!programId) return 'N/A';
    const prog = programs.find(p => p.id === programId);
    return prog ? prog.title : 'Unknown';
  };

  const handleEdit = (id: number) => {
    navigate(`/faculty-management/edit/${id}`);
  };

  const handleDelete = async (id: number) => {
    const facultyMember = faculty.find(f => f.id === id);
    if (!facultyMember) return;

    if (window.confirm(`Are you sure you want to delete "${facultyMember.full_name}"?`)) {
      try {
        await facultyAPI.delete(id);
        setSuccessMessage('Faculty deleted successfully!');
        setTimeout(() => setSuccessMessage(null), 3000);
        fetchFaculty();
      } catch (err: any) {
        console.error('Error deleting faculty:', err);
        const errorMsg = err.response?.data?.detail || 'Failed to delete faculty. Please try again.';
        setError(errorMsg);
        setTimeout(() => setError(null), 3000);
      }
    }
  };

  const filteredFaculty = faculty.filter(f =>
    f.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    f.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (f.cnic && f.cnic.includes(searchQuery)) ||
    f.designation.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Exclude users who have pending CONVENER/COORDINATOR role requests from the main Manage view (they should be shown under Pending)
  const visibleFaculty = filteredFaculty.filter((f) => {
    const req = f.user_id ? pendingRequestsMap[f.user_id] : undefined;
    if (!req) return true;
    // If there's a pending request for COORDINATOR or CONVENER, hide from manage list
    if (['COORDINATOR', 'CONVENER'].includes(req.role)) return false;
    return true;
  });

  return (
    <DashboardLayout 
      userName={user?.full_name || 'User'}
      userAvatar={user?.profile_picture || undefined}
    >
      <div className="p-6 space-y-6">
        {/* Success Message */}
        {successMessage && (
          <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded">
            {successMessage}
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
            {error}
          </div>
        )}

        {/* Header Section */}
        <div className="bg-gradient-to-r from-primary to-primary-dark rounded-lg p-6">
          <h2 className="text-2xl font-bold text-white mb-4">
            {user?.role === 'ADMIN' ? 'Faculty' : 'My Profile'}
          </h2>
          {user?.role === 'ADMIN' && (
            <Button variant="coral" onClick={() => navigate('/faculty-management')}>
              Add Faculty
            </Button>
          )}
        </div>

        {/* Faculty Details Table */}
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          {/* Table Header */}
          <div className="bg-primary px-6 py-4 flex items-center justify-between">
            <h3 className="text-white font-semibold text-lg">
              {user?.role === 'ADMIN' ? 'Faculty Details' : 'My Details'}
            </h3>
            <button
              onClick={() => setCollapsed(c => !c)}
              className="text-white hover:text-white/80 transition-transform"
              aria-label={collapsed ? 'Expand faculty list' : 'Collapse faculty list'}
            >
              <svg className={`w-5 h-5 ${collapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>

          {/* Search */}
          {!collapsed && (
          <div className="p-4 border-b border-gray-200">
            <div className="relative max-w-md">
              <input
                type="text"
                placeholder="Search by name, email, CNIC, or designation"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              />
              <svg
                className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 transform -translate-y-1/2"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>
          )}

          {/* Loading State */}
          {loading && !collapsed && (
            <div className="p-8 text-center text-gray-500">
              Loading faculty...
            </div>
          )}

          {/* Empty State */}
          {!loading && filteredFaculty.length === 0 && !collapsed && (
            <div className="p-8 text-center text-gray-500">
              {searchQuery ? 'No faculty found matching your search.' : 'No faculty available. Add faculty to get started.'}
            </div>
          )}

          {/* Table */}
          {!loading && filteredFaculty.length > 0 && !collapsed && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Sr. No</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Name</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Email</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Phone</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Role</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">CNIC</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Designation</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Department</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Program</th>
                    {user?.role === 'ADMIN' && (
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {visibleFaculty.map((facultyMember, index) => (
                    <tr key={facultyMember.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 text-sm text-gray-900">{index + 1}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{facultyMember.full_name}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{facultyMember.email}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{facultyMember.phone || 'N/A'}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">
                        <span className="px-2 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800">
                          {facultyMember.role}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-900">{facultyMember.cnic || 'N/A'}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">
                        {facultyMember.designation}
                        {facultyMember.user_id && pendingRequestsMap[facultyMember.user_id] && (
                          <div className="text-xs text-yellow-700 font-medium">Pending approval: {pendingRequestsMap[facultyMember.user_id].role}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-900">{getDepartmentName(facultyMember.department)}</td>
                      <td className="px-6 py-4 text-sm text-gray-900">{getProgramName(facultyMember.program)}</td>
                      {user?.role === 'ADMIN' && (
                        <td className="px-6 py-4 text-sm space-x-2">
                          <button
                            onClick={() => handleEdit(facultyMember.id)}
                            className="text-blue-600 hover:text-blue-800 font-medium"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(facultyMember.id)}
                            className="text-red-600 hover:text-red-800 font-medium"
                          >
                            Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
};
