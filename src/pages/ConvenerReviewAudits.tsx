import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { courseFoldersAPI } from '../services/api';
import { HeroBanner } from '../components/common/HeroBanner';
import { ConvenerReviewModal } from '../components/modals/ConvenerReviewModal';
import { RotateCcw, ArrowRight, XCircle } from 'lucide-react';
import type { AxiosError } from 'axios';

interface CourseFolderItem {
  id: number;
  course: { code: string; title: string };
  section: string;
  facultyName: string;
  status: string;
}

const ConvenerReviewAudits: React.FC = () => {
  const { user } = useAuth();
  const [folders, setFolders] = useState<CourseFolderItem[]>([]);
  const [processedFolders, setProcessedFolders] = useState<CourseFolderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingProcessed, setLoadingProcessed] = useState(false);
  const [selected, setSelected] = useState<CourseFolderItem | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [revertingId, setRevertingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await courseFoldersAPI.getAll({ status: 'AUDIT_COMPLETED', scope_all: 1 });
      const raw: any[] = Array.isArray(res.data) ? res.data : (res.data?.results || []);
      const mapped: CourseFolderItem[] = raw.map((f: any) => ({
        id: f.id,
        course: {
          code: f.course?.code || f.course_details?.code || 'N/A',
          title: f.course?.title || f.course_details?.title || 'Course',
        },
        section: f.section,
        facultyName: f.faculty?.user?.full_name || f.faculty_name || '—',
        status: f.status,
      }));
      setFolders(mapped);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadProcessed = async () => {
    setLoadingProcessed(true);
    try {
      // Load folders that were forwarded to HOD or rejected by convener
      const [forwardedRes, rejectedRes] = await Promise.all([
        courseFoldersAPI.getAll({ status: 'SUBMITTED_TO_HOD', scope_all: 1 }),
        courseFoldersAPI.getAll({ status: 'REJECTED_BY_CONVENER', scope_all: 1 }),
      ]);

      const parseResults = (res: any): CourseFolderItem[] => {
        const raw: any[] = Array.isArray(res.data) ? res.data : (res.data?.results || []);
        return raw.map((f: any) => ({
          id: f.id,
          course: {
            code: f.course?.code || f.course_details?.code || 'N/A',
            title: f.course?.title || f.course_details?.title || 'Course',
          },
          section: f.section,
          facultyName: f.faculty?.user?.full_name || f.faculty_name || '—',
          status: f.status,
        }));
      };

      const forwarded = parseResults(forwardedRes);
      const rejected = parseResults(rejectedRes);
      setProcessedFolders([...forwarded, ...rejected]);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingProcessed(false);
    }
  };

  useEffect(() => { load(); loadProcessed(); }, []);

  const revertDecision = async (id: number) => {
    if (!confirm('Are you sure you want to undo this decision? The folder will be moved back to "Awaiting Review".')) {
      return;
    }
    try {
      setRevertingId(id);
      setError(null);
      await courseFoldersAPI.revertDecision(id, { notes: 'Convener requested re-evaluation' });
      await load();
      await loadProcessed();
    } catch (e) {
      const err = e as AxiosError<{ error?: string }>;
      setError(err.response?.data?.error || 'Failed to revert decision');
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <DashboardLayout userName={user?.full_name}>
      <HeroBanner
        title="Review Audits"
        subtitle="Browse audit-completed folders, open reports, and forward to HOD"
      />

      <div className="p-6 space-y-6">
        {error && (
          <div className="p-3 bg-red-100 text-red-700 border border-red-300 rounded">
            {error}
          </div>
        )}

        {/* Awaiting Review Section */}
        <div className="bg-white rounded-xl shadow">
          <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Awaiting Your Review</h2>
            <button onClick={() => { load(); loadProcessed(); }} className="text-sm text-blue-600 hover:text-blue-800">
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="p-6 text-gray-600">Loading…</div>
          ) : folders.length === 0 ? (
            <div className="p-6 text-gray-600">No folders ready for review</div>
          ) : (
            <div className="divide-y">
              {folders.map(f => (
                <div key={f.id} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <div className="font-semibold text-gray-900">{f.course.code} - {f.course.title}</div>
                    <div className="text-sm text-gray-600">Section {f.section} • Faculty {f.facultyName}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a href={`/convener/folders/${f.id}/reports`} className="px-3 py-2 rounded bg-purple-100 text-purple-800 hover:bg-purple-200 text-sm">Open Reports</a>
                    <button onClick={() => { setSelected(f as any); setShowModal(true); }} className="px-3 py-2 rounded bg-green-600 text-white hover:bg-green-700 text-sm">Review & Forward</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recently Processed Section */}
        <div className="bg-white rounded-xl shadow">
          <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Recently Processed</h2>
            <span className="text-sm text-gray-500">Made a mistake? Click "Undo" to revert your decision.</span>
          </div>

          {loadingProcessed ? (
            <div className="p-6 text-gray-600">Loading…</div>
          ) : processedFolders.length === 0 ? (
            <div className="p-6 text-gray-500">No recently processed folders.</div>
          ) : (
            <div className="divide-y">
              {processedFolders.map(f => (
                <div key={f.id} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-gray-50">
                  <div className="flex items-center gap-3">
                    {f.status === 'SUBMITTED_TO_HOD' ? (
                      <ArrowRight className="w-5 h-5 text-blue-600" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600" />
                    )}
                    <div>
                      <div className="font-semibold text-gray-900">{f.course.code} - {f.course.title}</div>
                      <div className="text-sm text-gray-500">
                        Section {f.section} • Faculty {f.facultyName} •
                        <span className={f.status === 'SUBMITTED_TO_HOD' ? 'text-blue-600' : 'text-red-600'}>
                          {f.status === 'SUBMITTED_TO_HOD' ? ' Forwarded to HOD' : ' Rejected'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => revertDecision(f.id)}
                    disabled={revertingId === f.id}
                    className="inline-flex items-center px-4 py-2 rounded-lg bg-indigo-600 text-white border border-indigo-600 hover:bg-white hover:text-indigo-600 disabled:opacity-50 text-sm font-medium transition-all duration-200"
                  >
                    <RotateCcw className="w-4 h-4 mr-2" />
                    <span>{revertingId === f.id ? 'Reverting…' : 'Undo'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <ConvenerReviewModal
          isOpen={showModal}
          onClose={() => { setShowModal(false); setSelected(null); }}
          folderId={selected.id}
          folderName={`${selected.course.code} - ${selected.section}`}
          onSuccess={() => { load(); loadProcessed(); }}
        />
      )}
    </DashboardLayout>
  );
};

export default ConvenerReviewAudits;

