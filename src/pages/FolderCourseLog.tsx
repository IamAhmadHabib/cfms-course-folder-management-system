import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import CoordinatorFeedbackBox from '../components/common/CoordinatorFeedbackBox';
import AuditMemberFeedbackBox from '../components/common/AuditMemberFeedbackBox';
import { useReviewMode } from '../hooks/useReviewMode';
import { courseFoldersAPI } from '../services/api';
import { Pencil, Plus, Trash2 } from 'lucide-react';

interface FolderDetail {
  id: number;
  section: string;
  status?: string;
  course_title?: string;
  course_code?: string;
  instructor_name?: string;
  semester?: string;
  outline_content?: OutlineContent;
}

interface CourseLogEntry {
  id: string;
  lectureNo: number;
  date: string;
  duration: string;
  topicsCovered: string;
  evaluationInstruments: string;
}

interface OutlineContent {
  courseLogEntries?: CourseLogEntry[];
}

const FolderCourseLog: React.FC = () => {
  const params = useParams<{ id?: string; folderId?: string }>();
  const folderId = params.folderId ?? params.id;
  const navigate = useNavigate();
  const [data, setData] = useState<FolderDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const submittedStatuses = new Set<string>([
    'SUBMITTED', 'UNDER_REVIEW_BY_COORDINATOR', 'APPROVED_COORDINATOR', 'UNDER_AUDIT', 'AUDIT_COMPLETED', 'SUBMITTED_TO_HOD', 'UNDER_REVIEW_BY_HOD', 'APPROVED_BY_HOD', 'COMPLETED',
  ]);
  const { isCoordinatorReview, isAuditMemberReview, isConvenerReview, isHodReview, basePath } = useReviewMode();
  const [searchParams] = useSearchParams();
  const isReviewContext = isCoordinatorReview && searchParams.get('review') === '1';

  // Course log entries state
  const [logEntries, setLogEntries] = useState<CourseLogEntry[]>([
    {
      id: '1',
      lectureNo: 1,
      date: '2024-01-15',
      duration: '50 minutes',
      topicsCovered: 'Introduction to Software Engineering',
      evaluationInstruments: 'Quiz 1'
    },
    {
      id: '2',
      lectureNo: 2,
      date: '2024-01-17',
      duration: '50 minutes',
      topicsCovered: 'Software Development Life Cycle (SDLC)',
      evaluationInstruments: 'Assignment 1'
    },
  ]);

  const id = Number(folderId);
  const idForNav = isNaN(id) ? (data?.id ?? id) : id;

  useEffect(() => {
    let mounted = true;
    if (!id) return;
    // Use ultra-fast basic endpoint
    courseFoldersAPI.getBasic(id)
      .then((res) => {
        if (!mounted) return;
        setData(res.data);
        // Determine read-only based on status
        const s = res.data?.status as string | undefined;
        const submittedStatuses = new Set<string>([
          'SUBMITTED',
          'UNDER_REVIEW_BY_COORDINATOR',
          'APPROVED_COORDINATOR',
          'UNDER_AUDIT',
          'AUDIT_COMPLETED',
          'SUBMITTED_TO_HOD',
          'UNDER_REVIEW_BY_HOD',
          'APPROVED_BY_HOD',
          'COMPLETED',
        ]);
        // HOD can edit pending folders but not review folders
        const ro = s ? submittedStatuses.has(s) : false;
        const editableStatuses = new Set<string>(['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']);
        setReadOnly(ro || isAuditMemberReview || (isConvenerReview && !editableStatuses.has(s ?? '')) || (isHodReview && !editableStatuses.has(s ?? '')));
        // Load saved log entries from backend if exists
        if (res.data.outline_content?.courseLogEntries) {
          setLogEntries(res.data.outline_content.courseLogEntries);
        }
      })
      .catch(() => {
        if (mounted) {
          setData(null);
        }
      });
    return () => { mounted = false; };
  }, [id]);

  const courseTitle = data?.course_title || '—';
  const courseCode = data?.course_code || '—';

  const handleAddEntry = () => {
    const newEntry: CourseLogEntry = {
      id: Date.now().toString(),
      lectureNo: logEntries.length + 1,
      date: new Date().toISOString().split('T')[0],
      duration: '50 minutes',
      topicsCovered: '',
      evaluationInstruments: ''
    };
    setLogEntries([...logEntries, newEntry]);
    setEditingId(newEntry.id);
  };

  const handleDeleteEntry = (entryId: string) => {
    if (confirm('Are you sure you want to delete this lecture entry?')) {
      setLogEntries(logEntries.filter(entry => entry.id !== entryId));
    }
  };

  const handleUpdateEntry = (entryId: string, field: keyof CourseLogEntry, value: string | number) => {
    setLogEntries(logEntries.map(entry =>
      entry.id === entryId ? { ...entry, [field]: value } : entry
    ));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Get existing outline_content and merge with course log entries
      const existingContent = data?.outline_content || {};
      const outlineContent = {
        ...existingContent,
        courseLogEntries: logEntries,
      };

      await courseFoldersAPI.saveOutline(id, { outline_content: outlineContent });
      alert('Course log saved successfully!');
      setEditingId(null);
    } catch (error) {
      console.error('Error saving course log:', error);
      alert('Failed to save course log');
    } finally {
      setSaving(false);
    }
  };

  const userRole = isCoordinatorReview ? 'coordinator' : isHodReview ? 'hod' : isAuditMemberReview ? 'audit' : isConvenerReview ? 'convener' : 'faculty';

  return (
    <DashboardLayout userRole={userRole}>
      <div className="p-4 md:p-6">
        {/* Course chip */}
        <div className="inline-flex items-center px-4 py-2 rounded-full bg-indigo-200/60 text-indigo-900 text-sm font-medium mb-4">
          {courseTitle}
        </div>

        <div className="flex justify-between items-center mb-3">
          <h2 className="text-base md:text-lg font-semibold text-indigo-900">Course Log</h2>
        </div>


        <div className="bg-white border border-gray-300 rounded-md shadow-sm overflow-hidden">
          {/* Header */}
          <div className="border-b border-gray-300 bg-white px-6 py-4">
            <div className="flex items-start justify-between mb-3">
              <div className="text-left">
                <div className="text-lg font-bold text-gray-800 mb-1">Capital University of Science and Technology</div>
                <div className="text-base font-semibold text-gray-700 mb-0.5">Course Log: {courseTitle} ({courseCode})</div>
                <div className="text-sm text-gray-600">(Section-{data?.section || '—'}) {data?.semester || '—'}</div>
                <div className="text-sm text-gray-600 mt-2">Instructor: {data?.instructor_name || '—'}</div>
              </div>
              <img src="/cust-logo.png" alt="CUST Logo" className="w-20 h-20 opacity-90 ml-4 flex-shrink-0" />
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-300">
                  <th className="px-4 py-3 text-left font-semibold text-gray-700 border-r border-gray-300">Lecture<br />No.</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-700 border-r border-gray-300">Date</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-700 border-r border-gray-300">Duration</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-700 border-r border-gray-300">Topics Covered</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-700 border-r border-gray-300">Evaluation<br />Instruments Used</th>
                  <th className="px-4 py-3 text-center font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {logEntries.map((entry) => (
                  <tr key={entry.id} className={`border-b border-gray-300 ${editingId === entry.id ? 'bg-blue-50/30' : 'hover:bg-gray-50'}`}>
                    <td className="px-4 py-3 border-r border-gray-300">
                      <span className="text-gray-700">{entry.lectureNo}</span>
                    </td>
                    <td className="px-4 py-3 border-r border-gray-300">
                      {editingId === entry.id ? (
                        <input
                          type="date"
                          value={entry.date}
                          onChange={(e) => handleUpdateEntry(entry.id, 'date', e.target.value)}
                          disabled={readOnly}
                          className="w-full px-2 py-1 border border-gray-300 rounded focus:outline-none focus:border-indigo-500 text-gray-700 disabled:bg-gray-50 disabled:text-gray-400"
                        />
                      ) : (
                        <span className="text-gray-700">{entry.date}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 border-r border-gray-300">
                      <span className="text-gray-700">{entry.duration}</span>
                    </td>
                    <td className="px-4 py-3 border-r border-gray-300">
                      {editingId === entry.id ? (
                        <textarea
                          value={entry.topicsCovered}
                          onChange={(e) => handleUpdateEntry(entry.id, 'topicsCovered', e.target.value)}
                          disabled={readOnly}
                          className="w-full px-2 py-1 border border-gray-300 rounded focus:outline-none focus:border-indigo-500 min-h-[60px] text-gray-700 disabled:bg-gray-50 disabled:text-gray-400"
                          placeholder="Enter topics covered"
                        />
                      ) : (
                        <span className="text-gray-700">{entry.topicsCovered || '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 border-r border-gray-300">
                      {editingId === entry.id ? (
                        <input
                          type="text"
                          value={entry.evaluationInstruments}
                          onChange={(e) => handleUpdateEntry(entry.id, 'evaluationInstruments', e.target.value)}
                          disabled={readOnly}
                          className="w-full px-2 py-1 border border-gray-300 rounded focus:outline-none focus:border-indigo-500 text-gray-700 disabled:bg-gray-50 disabled:text-gray-400"
                          placeholder="e.g., Quiz 1, Assignment 2"
                        />
                      ) : (
                        <span className="text-gray-700">{entry.evaluationInstruments || '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        {editingId === entry.id ? (
                          <>
                            <button
                              onClick={() => setEditingId(null)}
                              disabled={readOnly}
                              className="text-green-600 hover:text-green-700 font-medium text-xs disabled:text-gray-400"
                            >
                              Done
                            </button>
                            <button
                              onClick={() => handleDeleteEntry(entry.id)}
                              disabled={readOnly}
                              className="text-red-600 hover:text-red-700 disabled:text-gray-400"
                              title="Delete"
                            >
                              <Trash2 size={16} />
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setEditingId(entry.id)}
                            disabled={readOnly}
                            className="text-indigo-600 hover:text-indigo-700 flex items-center gap-1 disabled:text-gray-400"
                            title="Edit"
                          >
                            <Pencil size={16} />
                            <span className="text-xs">Edit</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {logEntries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                      No lecture entries yet. Click "Add Lecture" to create one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex justify-center pb-4">
            <button
              onClick={handleAddEntry}
              disabled={readOnly}
              aria-disabled={readOnly}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-indigo-600 bg-white text-indigo-600 hover:bg-indigo-50 shadow-sm transition text-sm w-full md:w-auto ${readOnly ? 'disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed' : ''}`}
            >
              <Plus size={14} />
              <span className="leading-none">Add Lecture</span>
            </button>
          </div>
        </div>

        {/* Navigation buttons */}
        <div className="mt-6 flex justify-between items-center">
          <button
            onClick={() => navigate(`${basePath}/folder/${idForNav}/course-outline${isReviewContext ? '?review=1' : ''}`)}
            className="px-5 py-2 rounded-full bg-gray-500 text-white hover:bg-gray-600"
          >
            Previous
          </button>
          <button
            onClick={handleSave}
            disabled={saving || readOnly}
            className="px-6 py-2 rounded-full bg-green-600 text-white hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving...' : readOnly ? 'Read-only' : 'Save Changes'}
          </button>
          <button
            onClick={() => navigate(`${basePath}/folder/${idForNav}/attendance${isReviewContext ? '?review=1' : ''}`)}
            className="px-5 py-2 rounded-full bg-indigo-600 text-white hover:bg-indigo-700"
          >
            Next
          </button>
        </div>

        {isReviewContext && submittedStatuses.has((data?.status || '').toUpperCase()) && (
          <CoordinatorFeedbackBox folderId={id} section="COURSE_LOG" />
        )}

        {isAuditMemberReview && submittedStatuses.has((data?.status || '').toUpperCase()) && (
          <AuditMemberFeedbackBox folderId={id} section="COURSE_LOG" />
        )}
      </div>
    </DashboardLayout>
  );
};

export default FolderCourseLog;
