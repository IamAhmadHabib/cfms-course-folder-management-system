import React, { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { HeroBanner } from '../components/common/HeroBanner';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';

import { useAuth } from '../context/AuthContext';
import { courseFoldersAPI } from '../services/api';
import type { AxiosError } from 'axios';
import { RotateCcw, CheckCircle, XCircle } from 'lucide-react';

interface FolderItem {
  id: number;
  course_details?: { code?: string; title?: string };
  faculty_name?: string;
  term_name?: string;
  department_name?: string;
  program_name?: string | null;
  status: string;
  submitted_at?: string | null;
  coordinator_reviewed_at?: string | null;
}

const CoordinatorReview: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [processedFolders, setProcessedFolders] = useState<FolderItem[]>([]);
  const [actionNotes, setActionNotes] = useState<Record<number, string>>({});
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [returningId, setReturningId] = useState<number | null>(null);
  const [revertingId, setRevertingId] = useState<number | null>(null);
  const [loadingProcessed, setLoadingProcessed] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      // Pass active_role='COORDINATOR' for multi-role support (e.g. HOD as Coordinator)
      const params: Record<string, string | number> = { status: 'SUBMITTED', assigned_to_me: 1, active_role: 'COORDINATOR' };
      if (user?.program) params.program = user.program;
      const res = await courseFoldersAPI.getAll(params);
      const data = res.data as unknown;
      const hasResults = (x: unknown): x is { results: unknown } => typeof x === 'object' && x !== null && 'results' in x;
      let items: FolderItem[] = [];
      if (Array.isArray(data)) {
        items = data as FolderItem[];
      } else if (hasResults(data) && Array.isArray(data.results)) {
        items = data.results as FolderItem[];
      }
      setFolders(items);
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to load submitted folders');
    } finally {
      setLoading(false);
    }
  }, [user?.program]);

  const loadProcessed = useCallback(async () => {
    try {
      setLoadingProcessed(true);
      // Load folders that were approved or rejected by coordinator
      const params: Record<string, string | number> = { assigned_to_me: 1, active_role: 'COORDINATOR' };
      if (user?.program) params.program = user.program;
      const res = await courseFoldersAPI.getAll(params);
      const data = res.data as unknown;
      const hasResults = (x: unknown): x is { results: unknown } => typeof x === 'object' && x !== null && 'results' in x;
      let items: FolderItem[] = [];
      if (Array.isArray(data)) {
        items = data as FolderItem[];
      } else if (hasResults(data) && Array.isArray(data.results)) {
        items = data.results as FolderItem[];
      }
      // Filter to only show approved/rejected folders
      const processed = items.filter((f) => f.status === 'APPROVED_COORDINATOR' || f.status === 'REJECTED_COORDINATOR');
      setProcessedFolders(processed);
    } catch (e) {
      console.error('Failed to load processed folders', e);
    } finally {
      setLoadingProcessed(false);
    }
  }, [user?.program]);

  useEffect(() => { load(); loadProcessed(); }, [load, loadProcessed]);

  const approve = async (id: number) => {
    try {
      setApprovingId(id);
      await courseFoldersAPI.coordinatorReview(id, { action: 'approve', notes: actionNotes[id] || '' });
      // Optimistically drop from UI for snappier feedback
      setFolders((prev) => prev.filter((x) => x.id !== id));
      await load();
      await loadProcessed();
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to approve folder');
    } finally {
      setApprovingId(null);
    }
  };

  const requestChanges = async (id: number) => {
    try {
      if (!actionNotes[id] || actionNotes[id].trim().length < 5) {
        alert('Please add a brief note (at least 5 characters) explaining the changes required.');
        return;
      }
      setReturningId(id);
      await courseFoldersAPI.coordinatorReview(id, { action: 'reject', notes: actionNotes[id] });
      // Optimistically remove, then refresh to be safe
      setFolders((prev) => prev.filter((x) => x.id !== id));
      await load();
      await loadProcessed();
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to return folder');
    } finally {
      setReturningId(null);
    }
  };

  const revertDecision = async (id: number) => {
    if (!confirm('Are you sure you want to re-evaluate this folder? This will move it back to "Awaiting Review".')) {
      return;
    }
    try {
      setRevertingId(id);
      await courseFoldersAPI.revertDecision(id, { notes: 'Coordinator requested re-evaluation' });
      await load();
      await loadProcessed();
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to revert decision');
    } finally {
      setRevertingId(null);
    }
  };

  const layoutUserName = user?.full_name || 'Coordinator';
  const layoutUserAvatar = user?.profile_picture || undefined;

  return (
    <DashboardLayout userRole="coordinator" userName={layoutUserName} userAvatar={layoutUserAvatar}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <HeroBanner
          title="Review Submitted Folders"
          subtitle="Approve complete folders or return with notes for changes."
          rounded
        />

        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-800">Awaiting Your Review</h2>
            <Button variant="secondary" onClick={() => { load(); loadProcessed(); }}>Refresh</Button>
          </div>

          {error && <div className="mb-4 p-3 bg-red-100 text-red-700 border border-red-300 rounded">{error}</div>}

          {loading ? (
            <div className="py-10 text-center text-gray-600">Loading…</div>
          ) : folders.length === 0 ? (
            <div className="py-10 text-center text-gray-600">No submitted folders found.</div>
          ) : (
            <div className="space-y-4">
              {folders.map((f) => (
                <div key={f.id} className="border rounded-lg p-4 bg-white shadow-sm">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div>
                      <div className="text-gray-900 font-medium">
                        {f.course_details?.code ? `${f.course_details.code} — ` : ''}{f.course_details?.title || 'Course'}
                      </div>
                      <div className="text-gray-600 text-sm">
                        Faculty: {f.faculty_name || 'Unknown'}
                      </div>
                      <div className="text-gray-500 text-xs">
                        Term: {f.term_name || 'N/A'} • Submitted: {f.submitted_at ? new Date(f.submitted_at).toLocaleString() : 'N/A'}
                      </div>
                      <div className="text-gray-500 text-xs">
                        Dept: {f.department_name || 'N/A'}{f.program_name ? ` • Program: ${f.program_name}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recently Processed Folders - Re-evaluate Section */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-800">Recently Processed</h2>
            <span className="text-sm text-gray-500">Made a mistake? Click "Re-evaluate" to undo your decision.</span>
          </div>

          {loadingProcessed ? (
            <div className="py-6 text-center text-gray-600">Loading…</div>
          ) : processedFolders.length === 0 ? (
            <div className="py-6 text-center text-gray-500">No recently processed folders.</div>
          ) : (
            <div className="space-y-3">
              {processedFolders.map((f) => (
                <div key={f.id} className="border rounded-lg p-4 bg-gray-50 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {f.status === 'APPROVED_COORDINATOR' ? (
                      <CheckCircle className="w-5 h-5 text-green-600" />
                    ) : (
                      <XCircle className="w-5 h-5 text-amber-600" />
                    )}
                    <div>
                      <div className="text-gray-900 font-medium">
                        {f.course_details?.code ? `${f.course_details.code} — ` : ''}{f.course_details?.title || 'Course'}
                      </div>
                      <div className="text-gray-500 text-sm">
                        Faculty: {f.faculty_name || 'Unknown'} • {f.status === 'APPROVED_COORDINATOR' ? 'Approved' : 'Returned'}
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    onClick={() => revertDecision(f.id)}
                    disabled={revertingId === f.id}
                    className="flex items-center bg-indigo-600 border border-indigo-600 text-white hover:bg-white hover:text-indigo-600 transition-all duration-200"
                  >
                    <RotateCcw className="w-4 h-4 mr-2" />
                    <span>{revertingId === f.id ? 'Reverting…' : 'Re-evaluate'}</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default CoordinatorReview;
