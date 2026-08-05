import React, { useEffect, useMemo, useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { usersAPI } from '../services/api';
import { UserPlus, Users, Search, X, Check, AlertCircle } from 'lucide-react';

interface AuditUser {
  id: number;
  full_name: string;
  email?: string;
  cnic: string;
  role: string;
  roles?: string[];
  department?: number;
  department_name?: string;
  is_active: boolean;
}

type TabType = 'audit-members' | 'add-from-faculty';

export const ConvenerManageAuditMembers: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('audit-members');

  // Audit Members state
  const [members, setMembers] = useState<AuditUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<AuditUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [saving, setSaving] = useState(false);

  // Add from Faculty state
  const [facultyList, setFacultyList] = useState<AuditUser[]>([]);
  const [facultyLoading, setFacultyLoading] = useState(false);
  const [facultySearch, setFacultySearch] = useState('');
  const [addingRoleId, setAddingRoleId] = useState<number | null>(null);

  // Load audit members
  const loadAuditMembers = async () => {
    setLoading(true);
    setError(null);
    try {
      // Load users who have AUDIT_MEMBER as their role OR in their roles array
      const res = await usersAPI.getAll({ include_role: 'AUDIT_MEMBER', department: user?.department as any });
      const raw = (res.data?.results || res.data || []) as any[];
      const list: AuditUser[] = raw.map((u: any) => ({
        id: u.id,
        full_name: u.full_name,
        email: u.email,
        cnic: u.cnic,
        role: u.role,
        roles: u.roles || [],
        department: u.department,
        department_name: u.department_name,
        is_active: u.is_active,
      }));
      setMembers(list);
    } catch (e: any) {
      console.error(e);
      const apiMsg = e?.response?.data?.detail || e?.response?.data?.role?.[0];
      setError(apiMsg || 'Failed to load audit members');
    } finally {
      setLoading(false);
    }
  };

  // Load faculty members (potential audit members)
  const loadFacultyMembers = async () => {
    setFacultyLoading(true);
    try {
      // Load ALL FACULTY (not filtered by department so convener can add from any department)
      console.log('Convener department:', user?.department);
      const res = await usersAPI.getAll({ role: 'FACULTY' });
      const raw = (res.data?.results || res.data || []) as any[];
      console.log('Faculty loaded:', raw.length, 'members');
      const list: AuditUser[] = raw.map((u: any) => ({
        id: u.id,
        full_name: u.full_name,
        email: u.email,
        cnic: u.cnic,
        role: u.role,
        roles: u.roles || [],
        department: u.department,
        department_name: u.department_name,
        is_active: u.is_active,
      }));
      setFacultyList(list);
    } catch (e: any) {
      console.error(e);
    } finally {
      setFacultyLoading(false);
    }
  };

  // Load data based on active tab
  useEffect(() => {
    if (user) {
      if (activeTab === 'audit-members') {
        loadAuditMembers();
      } else {
        loadFacultyMembers();
      }
    }
  }, [user?.department, activeTab]);

  // Filter audit members
  const filteredMembers = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return members;
    return members.filter(m =>
      m.full_name.toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      m.cnic.includes(search)
    );
  }, [members, search]);

  // Filter faculty members (exclude those already having AUDIT_MEMBER role)
  const filteredFaculty = useMemo(() => {
    const q = facultySearch.toLowerCase().trim();
    let list = facultyList.filter(f => {
      // Exclude faculty who already have AUDIT_MEMBER role
      const hasAuditRole = f.roles?.includes('AUDIT_MEMBER') || f.role === 'AUDIT_MEMBER';
      return !hasAuditRole;
    });

    if (!q) return list;
    return list.filter(f =>
      f.full_name.toLowerCase().includes(q) ||
      (f.email || '').toLowerCase().includes(q) ||
      f.cnic.includes(facultySearch)
    );
  }, [facultyList, facultySearch]);

  // Remove audit member role
  const onRemoveAuditRole = async (member: AuditUser) => {
    if (!window.confirm(`Remove audit member role from "${member.full_name}"?`)) return;
    try {
      // If primary role is AUDIT_MEMBER and they have other roles, we need to handle differently
      if (member.role === 'AUDIT_MEMBER' && (!member.roles || member.roles.length <= 1)) {
        // This is a dedicated audit member - delete the user
        await usersAPI.delete(member.id);
        setSuccess('Audit member deleted');
      } else {
        // This user has AUDIT_MEMBER as a secondary role - just remove it
        await usersAPI.removeRole(member.id, 'AUDIT_MEMBER');
        setSuccess('Audit member role removed');
      }
      setTimeout(() => setSuccess(null), 2000);
      loadAuditMembers();
    } catch (e: any) {
      console.error(e);
      setError(e?.response?.data?.detail || 'Failed to remove audit member role');
      setTimeout(() => setError(null), 3000);
    }
  };

  // Add audit member role to faculty
  const onAddAuditRole = async (faculty: AuditUser) => {
    setAddingRoleId(faculty.id);
    try {
      await usersAPI.addRole(faculty.id, 'AUDIT_MEMBER');
      setSuccess(`Added audit member role to ${faculty.full_name}`);
      setTimeout(() => setSuccess(null), 2000);
      // Refresh both lists
      loadFacultyMembers();
      loadAuditMembers();
    } catch (e: any) {
      console.error(e);
      setError(e?.response?.data?.detail || 'Failed to add audit member role');
      setTimeout(() => setError(null), 3000);
    } finally {
      setAddingRoleId(null);
    }
  };

  const startEdit = (m: AuditUser) => {
    setEditTarget(m);
    setEditName(m.full_name);
    setEditEmail(m.email || '');
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    setSaving(true);
    setError(null);
    try {
      await usersAPI.partialUpdate(editTarget.id, { full_name: editName.trim(), email: editEmail || null });
      setSuccess('Member updated');
      setTimeout(() => setSuccess(null), 1500);
      setEditTarget(null);
      loadAuditMembers();
    } catch (e: any) {
      console.error(e);
      setError(e?.response?.data?.detail || 'Failed to update member');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout userName={user?.full_name || 'User'} userAvatar={user?.profile_picture || undefined}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary to-primary-dark rounded-lg p-6">
          <h2 className="text-2xl font-bold text-white mb-2">Manage Audit Members</h2>
          <p className="text-white/90">Add audit member role to faculty or manage existing audit members</p>
        </div>

        {/* Alerts */}
        {success && (
          <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded flex items-center gap-2">
            <Check className="w-5 h-5" />
            {success}
          </div>
        )}
        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded flex items-center gap-2">
            <AlertCircle className="w-5 h-5" />
            {error}
          </div>
        )}

        {/* Tabs */}
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <div className="border-b border-gray-200">
            <nav className="flex -mb-px">
              <button
                onClick={() => setActiveTab('audit-members')}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'audit-members'
                  ? 'border-primary text-primary bg-primary/5'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
              >
                <Users className="w-4 h-4" />
                Current Audit Members ({members.length})
              </button>
              <button
                onClick={() => setActiveTab('add-from-faculty')}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${activeTab === 'add-from-faculty'
                  ? 'border-primary text-primary bg-primary/5'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
              >
                <UserPlus className="w-4 h-4" />
                Add from Faculty
              </button>
            </nav>
          </div>

          {/* Tab Content */}
          {activeTab === 'audit-members' ? (
            <div>
              {/* Search Bar */}
              <div className="p-4 border-b border-gray-200">
                <div className="relative max-w-md w-full">
                  <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search by name, email, or CNIC"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
                  />
                </div>
              </div>

              {/* Members Table */}
              {loading ? (
                <div className="p-8 text-center text-gray-500">Loading members...</div>
              ) : filteredMembers.length === 0 ? (
                <div className="p-8 text-center text-gray-500">
                  {search ? 'No members match your search.' : 'No audit members found. Use "Add from Faculty" tab to add existing faculty members as audit members.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Sr. No</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Name</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Email</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">CNIC</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Roles</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Status</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {filteredMembers.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 text-sm text-gray-900">{idx + 1}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{m.full_name}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{m.email || 'N/A'}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{m.cnic}</td>
                          <td className="px-6 py-4 text-sm">
                            <div className="flex flex-wrap gap-1">
                              {/* Display all roles as badges */}
                              {m.roles && m.roles.length > 0 ? (
                                m.roles.map((role: string) => (
                                  <span
                                    key={role}
                                    className={`px-2 py-1 text-xs font-semibold rounded-full ${role === 'FACULTY' ? 'bg-blue-100 text-blue-700' :
                                      role === 'AUDIT_MEMBER' ? 'bg-green-100 text-green-700' :
                                        role === 'COORDINATOR' ? 'bg-orange-100 text-orange-700' :
                                          'bg-purple-100 text-purple-700'
                                      }`}
                                  >
                                    {role.replace('_', ' ')}
                                  </span>
                                ))
                              ) : (
                                <span className={`px-2 py-1 text-xs font-semibold rounded-full ${m.role === 'FACULTY' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                                  }`}>
                                  {m.role}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-900">
                            <span className={`px-2 py-1 text-xs font-semibold rounded-full ${m.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-700'}`}>
                              {m.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm space-x-2">
                            <button onClick={() => startEdit(m)} className="text-blue-600 hover:text-blue-800 font-medium">Edit</button>
                            <button onClick={() => onRemoveAuditRole(m)} className="text-red-600 hover:text-red-800 font-medium">
                              {m.role === 'AUDIT_MEMBER' ? 'Delete' : 'Remove Role'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div>
              {/* Search Bar for Faculty */}
              <div className="p-4 border-b border-gray-200">
                <div className="relative max-w-md w-full">
                  <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search faculty by name, email, or CNIC"
                    value={facultySearch}
                    onChange={(e) => setFacultySearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
                  />
                </div>
              </div>

              {/* Faculty Table */}
              {facultyLoading ? (
                <div className="p-8 text-center text-gray-500">Loading faculty members...</div>
              ) : filteredFaculty.length === 0 ? (
                <div className="p-8 text-center text-gray-500">
                  {facultySearch
                    ? 'No faculty members match your search.'
                    : 'No available faculty members. All faculty in your department already have the audit member role.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Sr. No</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Name</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Email</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">CNIC</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Department</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Status</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {filteredFaculty.map((f, idx) => (
                        <tr key={f.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 text-sm text-gray-900">{idx + 1}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{f.full_name}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{f.email || 'N/A'}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{f.cnic}</td>
                          <td className="px-6 py-4 text-sm text-gray-900">{f.department_name || '—'}</td>
                          <td className="px-6 py-4 text-sm">
                            <span className={`px-2 py-1 text-xs font-semibold rounded-full ${f.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-700'}`}>
                              {f.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm">
                            <button
                              onClick={() => onAddAuditRole(f)}
                              disabled={addingRoleId === f.id}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-dark transition-colors disabled:opacity-50"
                            >
                              {addingRoleId === f.id ? (
                                <>
                                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                  Adding...
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-4 h-4" />
                                  Add as Audit Member
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Edit Modal */}
        {editTarget && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl w-full max-w-md shadow p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Edit Audit Member</h3>
                <button onClick={() => setEditTarget(null)} className="text-gray-600 hover:text-gray-900">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                  <input className="w-full border rounded px-3 py-2" value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input className="w-full border rounded px-3 py-2" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
                </div>
                {error && <div className="p-3 bg-red-100 border border-red-300 text-red-700 rounded">{error}</div>}
                <div className="flex justify-end gap-3">
                  <button className="px-4 py-2 border rounded hover:bg-gray-50" onClick={() => setEditTarget(null)} disabled={saving}>Cancel</button>
                  <button className="px-4 py-2 rounded bg-primary text-white disabled:opacity-50" disabled={saving || !editName.trim()} onClick={saveEdit}>{saving ? 'Saving…' : 'Save'}</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ConvenerManageAuditMembers;