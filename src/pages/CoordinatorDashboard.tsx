import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { courseFoldersAPI } from '../services/api';
import { ClipboardList, CheckCircle, AlertTriangle, FileSearch, RotateCcw } from 'lucide-react';

export const CoordinatorDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folders, setFolders] = useState<any[]>([]);
  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      // Pass active_role='COORDINATOR' to ensure backend treats us as coordinator even if primary role is HOD
      const params: Record<string, number | string> = { assigned_to_me: 1, active_role: 'COORDINATOR' };
      if (user?.program) params.program = user.program;
      const response = await courseFoldersAPI.getAll(params as any);
      const items = Array.isArray(response.data) ? response.data : response.data.results || [];
      setFolders(items);
    } catch (e: unknown) {
      console.error('Failed to load dashboard data', e);
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.program]);

  const counts = useMemo(() => {
    const pending = folders.filter((f) => f.status === 'SUBMITTED').length;
    const approved = folders.filter((f) => f.status === 'APPROVED_COORDINATOR').length;
    const returned = folders.filter((f) => f.status === 'REJECTED_COORDINATOR').length;
    const total = pending + approved + returned; // show only items relevant to coordinator workflow
    return { total, pending, approved, returned };
  }, [folders]);

  return (
    <DashboardLayout
      userRole="coordinator"
      userName={user?.full_name || 'Coordinator'}
      userAvatar={user?.profile_picture || undefined}
    >
      <div className="p-6 space-y-6">
        {/* Header with University Background */}
        <div
          className="relative rounded-lg overflow-hidden"
          style={{
            backgroundImage: 'url(/background-image.jpg)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            minHeight: '220px',
          }}
        >
          <div className="absolute inset-0 bg-primary/70" />

          <div className="relative z-10 flex flex-col items-center justify-center py-10 px-6">
            <div className="w-24 h-24 rounded-full bg-white overflow-hidden mb-4 border-4 border-white shadow-lg">
              {user?.profile_picture ? (
                <img src={user.profile_picture} alt={user.full_name || 'Coordinator'} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-primary text-4xl font-bold">
                  {user?.full_name?.charAt(0) || 'C'}
                </div>
              )}
            </div>
            <h2 className="text-3xl font-bold text-white">{user?.full_name || 'Coordinator'}</h2>
            {user?.program_name && (
              <p className="text-white/80 text-sm mt-1">Program: {user.program_name}</p>
            )}
          </div>
        </div>

        {/* Dashboard Cards - neutral UI */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-medium text-gray-500">Pending Review</h3>
                <p className="mt-2 text-3xl font-bold text-slate-800">{counts.pending}</p>
              </div>
              <div className="p-3 rounded-full bg-slate-50 text-slate-700">
                <ClipboardList className="w-5 h-5" />
              </div>
            </div>

          </div>

          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-medium text-gray-500">Approved</h3>
                <p className="mt-2 text-3xl font-bold text-slate-800">{counts.approved}</p>
              </div>
              <div className="p-3 rounded-full bg-slate-50 text-green-700">
                <CheckCircle className="w-5 h-5" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-medium text-gray-500">Returned</h3>
                <p className="mt-2 text-3xl font-bold text-slate-800">{counts.returned}</p>
              </div>
              <div className="p-3 rounded-full bg-slate-50 text-amber-700">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
          </div>
        </div>

        {/* Totals */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">Total folders assigned to you</p>
            <p className="text-2xl font-bold text-slate-800">{counts.total}</p>
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          {loading && (
            <div className="mt-3 text-sm text-gray-600">Loading…</div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center">
            <FileSearch className="w-5 h-5 mr-2 text-primary" />
            Quick Actions
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              onClick={() => navigate('/coordinator/review')}
              className="flex items-center justify-between p-4 bg-primary/10 rounded-lg hover:bg-primary/20 transition-colors border border-primary/20"
            >
              <div className="flex items-center">
                <ClipboardList className="w-6 h-6 text-primary mr-3" />
                <div className="text-left">
                  <p className="font-medium text-gray-900">Review Submitted Folders</p>
                  <p className="text-sm text-gray-600">Approve, return, or re-evaluate decisions</p>
                </div>
              </div>
              <span className="bg-primary text-white px-3 py-1 rounded-full text-sm font-medium">
                {counts.pending} pending
              </span>
            </button>

            <button
              onClick={() => navigate('/coordinator/review')}
              className="flex items-center justify-between p-4 bg-amber-50 rounded-lg hover:bg-amber-100 transition-colors border border-amber-200"
            >
              <div className="flex items-center">
                <RotateCcw className="w-6 h-6 text-amber-600 mr-3" />
                <div className="text-left">
                  <p className="font-medium text-gray-900">Recently Processed</p>
                  <p className="text-sm text-gray-600">Undo your previous decisions if needed</p>
                </div>
              </div>
              <span className="bg-amber-100 text-amber-700 px-3 py-1 rounded-full text-sm font-medium">
                {counts.approved + counts.returned} processed
              </span>
            </button>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};
