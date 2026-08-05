import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { HeroBanner } from '../components/common/HeroBanner';
import { useAuth } from '../context/AuthContext';
import { courseFoldersAPI } from '../services/api';
import { RotateCcw } from 'lucide-react';
import type { AxiosError } from 'axios';

interface MyReportItem {
  folderId: number;
  courseCode: string;
  courseTitle: string;
  instructor?: string | null;
  section: string;
  term: string;
  decision: string | null;
  submitted: boolean;
  submittedAt?: string | null;
  fileUrl?: string | null;
  folderStatus?: string | null;
}

const AuditMemberReports: React.FC = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<MyReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [resettingId, setResettingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      // Use the dedicated my_audit_reports endpoint (now working after backend fixes)
      // By default it returns submitted reports
      const res = await courseFoldersAPI.getMyAuditReports();
      const raw: any[] = Array.isArray(res.data) ? res.data : [];

      const mapped: MyReportItem[] = raw.map(r => ({
        folderId: r.folder_id,
        courseCode: r.course?.code || 'N/A',
        courseTitle: r.course?.title || 'Course',
        instructor: r.faculty || r.faculty_name || '—',
        section: r.section || 'N/A',
        term: r.term || 'N/A',
        decision: r.decision || null,
        submitted: !!r.submitted,
        submittedAt: r.submitted_at || null,
        fileUrl: r.file_url || null,
        folderStatus: r.folder_status || null,
      }));
      setItems(mapped);
    } catch (e) {
      console.error('Error loading audit reports:', e);
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id) load();
  }, [user?.id]);

  const resetFeedback = async (folderId: number) => {
    if (!confirm('Are you sure you want to reset your feedback? This will allow you to re-submit your evaluation.')) {
      return;
    }
    try {
      setResettingId(folderId);
      setError(null);
      await courseFoldersAPI.resetAuditFeedback(folderId);
      await load();
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to reset feedback');
    } finally {
      setResettingId(null);
    }
  };

  // Check if folder can be reset (only if still in audit stage)
  const canReset = (item: MyReportItem) => {
    return item.submitted && ['UNDER_AUDIT', 'AUDIT_COMPLETED'].includes(item.folderStatus || '');
  };

  return (
    <DashboardLayout userRole="audit" userName={user?.full_name} userAvatar={user?.profile_picture || undefined}>
      <div className="p-6 space-y-6">
        <HeroBanner title="My Audit Reports" subtitle="Your submitted feedback and decisions" />

        {error && (
          <div className="p-3 bg-red-100 text-red-700 border border-red-300 rounded">
            {error}
          </div>
        )}

        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="bg-primary px-6 py-4 text-white font-semibold flex items-center justify-between">
            <span>Reports</span>
            <span className="text-sm text-white/80">Made a mistake? Click "Re-evaluate" to undo your submission.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Course</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Instructor</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Section</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Term</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Submitted At</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">File</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {loading ? (
                  <tr><td colSpan={8} className="px-6 py-8 text-center text-gray-500">Loading…</td></tr>
                ) : items.length === 0 ? (
                  <tr><td colSpan={8} className="px-6 py-8 text-center text-gray-500">No reports yet</td></tr>
                ) : (
                  items.map((r, idx) => {
                    const status = (r.submitted ? (r.decision || 'SUBMITTED') : 'PENDING').toString().toUpperCase();
                    const color = status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' : status === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700';
                    return (
                      <tr key={`${r.folderId}-${idx}`} className="hover:bg-gray-50">
                        <td className="px-6 py-4 text-sm text-gray-900">{r.courseCode} - {r.courseTitle}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{r.instructor || '—'}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{r.section}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{r.term}</td>
                        <td className="px-6 py-4 text-sm"><span className={`px-2 py-1 rounded-full text-xs font-semibold ${color}`}>{status}</span></td>
                        <td className="px-6 py-4 text-sm text-gray-900">{r.submittedAt ? new Date(r.submittedAt).toLocaleString() : '—'}</td>
                        <td className="px-6 py-4 text-sm">
                          {r.fileUrl ? (
                            <a href={r.fileUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:text-blue-800">Open</a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm">
                          {canReset(r) ? (
                            <button
                              onClick={() => resetFeedback(r.folderId)}
                              disabled={resettingId === r.folderId}
                              className="inline-flex items-center px-3 py-1.5 rounded-md bg-amber-100 text-amber-700 hover:bg-amber-200 disabled:opacity-50 text-sm font-medium"
                            >
                              <RotateCcw className="w-4 h-4 mr-1" />
                              {resettingId === r.folderId ? 'Resetting…' : 'Re-evaluate'}
                            </button>
                          ) : (
                            <span className="text-gray-400 text-xs">Cannot reset</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default AuditMemberReports;

