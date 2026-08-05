import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { courseFoldersAPI } from '../services/api';
import { FolderCheck, Loader2, BookOpen, Calendar, RotateCcw, CheckCircle, XCircle } from 'lucide-react';
import type { AxiosError } from 'axios';

interface CourseFolder {
  id: number;
  course_details: {
    code: string;
    title: string;
  };
  section: string;
  term_name: string;
  status: string;
  submitted_at: string | null;
  hod_reviewed_at?: string | null;
  faculty_details?: {
    user_details?: {
      full_name: string;
    };
  };
  faculty_name?: string;
}

const statusLabels: Record<string, string> = {
  APPROVED_BY_HOD: 'Approved by HOD',
  REJECTED_BY_HOD: 'Rejected by HOD',
};

const statusColors: Record<string, string> = {
  APPROVED_BY_HOD: 'bg-green-100 text-green-800',
  REJECTED_BY_HOD: 'bg-red-100 text-red-800',
};

export const HODCompletedFolders: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [folders, setFolders] = useState<CourseFolder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<number | null>(null);

  const fetchFolders = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = {};
      if (user?.department) params.department = user.department;

      const response = await courseFoldersAPI.getAll(params);
      const data = Array.isArray(response.data) ? response.data : response.data.results || [];
      // Filter to show both approved and rejected by HOD
      const processed = data.filter((f: any) =>
        ['APPROVED_BY_HOD', 'REJECTED_BY_HOD'].includes(f.status)
      );
      setFolders(processed);
      setError(null);
    } catch (err: any) {
      console.error('Error loading completed folders:', err);
      setError(err.response?.data?.error || 'Failed to load completed folders');
    } finally {
      setLoading(false);
    }
  }, [user?.department]);

  useEffect(() => {
    fetchFolders();
  }, [fetchFolders]);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const revertDecision = async (id: number) => {
    if (!confirm('Are you sure you want to re-evaluate this folder? This will move it back to "Submitted to HOD" status.')) {
      return;
    }
    try {
      setRevertingId(id);
      setError(null);
      await courseFoldersAPI.revertDecision(id, { notes: 'HOD requested re-evaluation' });
      await fetchFolders();
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to revert decision');
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <DashboardLayout userRole="hod" userName={user?.full_name || 'HOD'} userAvatar={user?.profile_picture || undefined}>
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-800">Completed Folders</h1>
            <p className="text-gray-600 mt-2">
              Folders that have been approved or rejected. Made a mistake? Click "Re-evaluate" to undo.
            </p>
          </div>
          <button
            onClick={fetchFolders}
            className="px-4 py-2 text-sm text-blue-600 hover:text-blue-800"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-800">{error}</p>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-lg shadow-sm p-12 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-slate-600 animate-spin" />
          </div>
        ) : folders.length === 0 ? (
          <div className="bg-white rounded-lg shadow-md p-12 text-center">
            <FolderCheck className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-700 mb-2">
              No Completed Folders
            </h3>
            <p className="text-gray-500">
              Approved and rejected folders will appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {folders.map((folder) => (
              <div key={folder.id} className="bg-white rounded-lg shadow-sm border border-gray-100 p-6 space-y-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {folder.status === 'APPROVED_BY_HOD' ? (
                      <CheckCircle className="w-6 h-6 text-green-600" />
                    ) : (
                      <XCircle className="w-6 h-6 text-red-600" />
                    )}
                    <div>
                      <div className="flex items-center text-sm text-gray-500 mb-1">
                        <BookOpen className="w-4 h-4 mr-2 text-slate-600" />
                        Section {folder.section}
                      </div>
                      <h3 className="text-lg font-semibold text-gray-800">
                        {folder.course_details?.title || 'Untitled Course'}
                      </h3>
                      <p className="text-gray-600 text-sm">
                        {folder.course_details?.code || 'No Code'}
                      </p>
                      <p className="text-gray-500 text-xs mt-1">
                        Faculty: {folder.faculty_name || 'Unknown'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${statusColors[folder.status] || 'bg-gray-100 text-gray-800'
                      }`}
                  >
                    {statusLabels[folder.status] || folder.status?.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="flex items-center text-sm text-gray-600">
                  <Calendar className="w-4 h-4 mr-2 text-gray-400" />
                  {folder.status === 'APPROVED_BY_HOD' ? 'Approved' : 'Rejected'} on {formatDate(folder.hod_reviewed_at || folder.submitted_at)}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => navigate(`/hod/folder/${folder.id}/title-page`)}
                    className="flex-1 bg-slate-600 hover:bg-slate-700 text-white font-medium py-2 px-4 rounded-lg transition-colors duration-200"
                  >
                    View Folder
                  </button>
                  <button
                    onClick={() => revertDecision(folder.id)}
                    disabled={revertingId === folder.id}
                    className="inline-flex items-center px-4 py-2 rounded-lg bg-amber-100 text-amber-700 hover:bg-amber-200 disabled:opacity-50 font-medium transition-colors duration-200"
                  >
                    <RotateCcw className="w-4 h-4 mr-1" />
                    {revertingId === folder.id ? 'Reverting…' : 'Re-evaluate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

