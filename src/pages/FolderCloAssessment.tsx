import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useReviewMode } from '../hooks/useReviewMode';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { courseFoldersAPI } from '../services/api';
import { Upload, Trash2, FileText, Download } from 'lucide-react';
import CoordinatorFeedbackBox from '../components/common/CoordinatorFeedbackBox';
import AuditMemberFeedbackBox from '../components/common/AuditMemberFeedbackBox';

interface FileRecord {
  fileName: string;
  uploadDate: string;
  fileSize: number;
}

const FolderCloAssessment: React.FC = () => {
  const params = useParams<{ id?: string; folderId?: string }>();
  const idParam = params.id ?? params.folderId;
  const id = Number(idParam);
  const navigate = useNavigate();
  const { basePath, isCoordinatorReview, isAuditMemberReview, isHodReview, isConvenerReview } = useReviewMode();
  const [searchParams] = useSearchParams();
  const isReviewContext = isCoordinatorReview && searchParams.get('review') === '1';
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [readOnly, setReadOnly] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<FileRecord | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const submittedStatuses = new Set<string>(['SUBMITTED', 'UNDER_REVIEW_BY_COORDINATOR', 'APPROVED_COORDINATOR', 'UNDER_AUDIT', 'AUDIT_COMPLETED', 'SUBMITTED_TO_HOD', 'UNDER_REVIEW_BY_HOD', 'APPROVED_BY_HOD', 'COMPLETED']);

  useEffect(() => {
    loadRecord();
  }, [id]);

  const loadRecord = async () => {
    if (!id) return;
    try {
      setLoading(true);
      const response = await courseFoldersAPI.getBasic(id);
      const outlineContent = response.data.outline_content || {};
      const s = (response.data?.status || '').toUpperCase();
      setStatus(s);
      const editableStatuses = new Set<string>(['DRAFT', 'REJECTED_COORDINATOR', 'REJECTED_BY_CONVENER', 'REJECTED_BY_HOD']);
      // HOD can edit pending folders but not review folders
      setReadOnly(submittedStatuses.has(s) || isAuditMemberReview || (isConvenerReview && !editableStatuses.has(s)) || (isHodReview && !editableStatuses.has(s)));
      setUploadedFile(outlineContent.cloAssessment || null);
    } catch (err) {
      console.error('Error loading CLO assessment:', err);
      setError('Failed to load CLO assessment');
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = (file: File | null) => {
    if (readOnly) return;
    if (file && file.type !== 'application/pdf') {
      setError('Please select a PDF file');
      return;
    }
    setSelectedFile(file);
    setError(null);
  };

  const handleUpload = async () => {
    if (readOnly) return;
    if (!selectedFile || !id) return;
    try {
      setSaving(true);
      setError(null);

      // Create FormData for file upload
      const formData = new FormData();
      formData.append('file', selectedFile);

      // Upload file to backend
      await courseFoldersAPI.uploadCloAssessment(id, formData);

      // Reload folder data to get updated file info
      await loadRecord();

      setSelectedFile(null);
    } catch (err: any) {
      console.error('Error uploading CLO assessment:', err);
      setError(err.response?.data?.error || 'Failed to upload file');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (readOnly) return;
    if (!id) return;
    try {
      setSaving(true);
      setError(null);

      // Call the delete API endpoint
      await courseFoldersAPI.deleteCloAssessment(id);

      // Reload to sync state
      await loadRecord();
    } catch (err: any) {
      console.error('Error deleting file:', err);
      setError(err.response?.data?.error || 'Failed to delete file');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async () => {
    if (!uploadedFile) return;

    try {
      const response = await courseFoldersAPI.downloadCloAssessment(id);

      // Create a blob URL and trigger download
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', uploadedFile.fileName || 'clo_assessment.pdf');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading file:', err);
      setError('Failed to download file');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFileSelect(files[0]);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <div className="text-gray-500">Loading...</div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <button onClick={() => navigate(-1)} className="text-indigo-600 hover:text-indigo-700 mb-4 flex items-center">← Back</button>
          <h1 className="text-2xl font-bold text-gray-800">CLO Assessment</h1>
          <p className="text-gray-600 mt-1">Upload the CLO assessment evidence document</p>
        </div>

        {error && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md text-red-700">{error}</div>
        )}

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <h2 className="text-lg font-semibold text-gray-800 mb-4">Upload CLO Assessment</h2>

          {!uploadedFile ? (
            <div>
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300 hover:border-gray-400'}`}>
                <Upload className="w-12 h-12 mx-auto text-gray-400 mb-4" />
                <p className="text-gray-600 mb-2">Drag and drop your PDF file here, or click to browse</p>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                  className="hidden"
                  id="file-upload-clo"
                  disabled={readOnly}
                />
                <label
                  htmlFor="file-upload-clo"
                  className={`inline-block px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 ${readOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  Choose File
                </label>
                <p className="text-sm text-gray-500 mt-2">PDF files only, max 10MB</p>
              </div>

              {selectedFile && (
                <div className="mt-4 p-4 bg-gray-50 rounded-md flex items-center justify-between">
                  <div className="flex items-center">
                    <FileText className="w-5 h-5 text-gray-400 mr-3" />
                    <div>
                      <p className="text-sm font-medium text-gray-800">{selectedFile.name}</p>
                      <p className="text-xs text-gray-500">{formatFileSize(selectedFile.size)}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setSelectedFile(null)} className="px-3 py-1 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
                    <button onClick={handleUpload} disabled={saving} className="px-4 py-1 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 disabled:opacity-50">{saving ? 'Uploading...' : 'Upload'}</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 bg-green-50 border border-green-200 rounded-md">
              <div className="flex items-start justify-between">
                <div className="flex items-start">
                  <FileText className="w-5 h-5 text-green-600 mr-3 mt-0.5" />
                  <div>
                    <p className="font-medium text-gray-800">{uploadedFile.fileName}</p>
                    <p className="text-sm text-gray-600 mt-1">Uploaded on {formatDate(uploadedFile.uploadDate)}</p>
                    <p className="text-xs text-gray-500">{formatFileSize(uploadedFile.fileSize)}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleDownload}
                    className="text-indigo-600 hover:text-indigo-700 p-2"
                    title="Download file"
                  >
                    <Download className="w-5 h-5" />
                  </button>
                  {!readOnly && (
                    <button
                      onClick={handleDelete}
                      disabled={saving}
                      className="text-red-600 hover:text-red-700 disabled:opacity-50"
                      title="Delete file"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-between items-center">
          <button onClick={() => navigate(`${basePath}/folder/${id}/folder-review-report${isReviewContext ? '?review=1' : ''}`)} className="px-6 py-3 bg-gray-600 text-white rounded-full hover:bg-gray-700 font-medium transition-colors">Previous: Course Review Report</button>

          {isCoordinatorReview ? (
            // Coordinator - if they are viewing a folder in coordinator REVIEW mode (query ?review=1)
            // the next page should be the folder decision screen. If they are a coordinator but
            // not in review mode (editor/pending flows) offer the Submit Folder navigation when allowed.
            isReviewContext ? (
              <button onClick={() => navigate(`${basePath}/folder/${id}/decision${isReviewContext ? '?review=1' : ''}`)} className="px-6 py-3 bg-indigo-900 text-white rounded-full hover:bg-indigo-800 font-medium transition-colors">Next: Folder Decision</button>
            ) : (
              // coordinator edit/pending flow: show submit button when editable
              ((!readOnly) || (isConvenerReview && status && !new Set<string>(['SUBMITTED', 'UNDER_REVIEW_BY_COORDINATOR', 'APPROVED_COORDINATOR', 'UNDER_AUDIT', 'AUDIT_COMPLETED', 'SUBMITTED_TO_HOD', 'UNDER_REVIEW_BY_HOD', 'APPROVED_BY_HOD', 'COMPLETED']).has(status))) && (
                <button onClick={() => navigate(`${basePath}/folder/${id}/submit${isReviewContext ? '?review=1' : ''}`)} className="px-6 py-3 bg-indigo-900 text-white rounded-full hover:bg-indigo-800 font-medium transition-colors">Next: Submit Folder</button>
              )
            )
          ) : isHodReview ? (
            // HOD: Show Submit Folder for pending folders (editable), Decision for review folders (submitted)
            status && new Set<string>(['SUBMITTED_TO_HOD', 'UNDER_REVIEW_BY_HOD']).has(status) ? (
              <button onClick={() => navigate(`${basePath}/folder/${id}/decision`)} className="px-6 py-3 bg-indigo-900 text-white rounded-full hover:bg-indigo-800 font-medium transition-colors">Next: Folder Decision</button>
            ) : (
              !readOnly && (
                <button onClick={() => navigate(`${basePath}/folder/${id}/submit`)} className="px-6 py-3 bg-indigo-900 text-white rounded-full hover:bg-indigo-800 font-medium transition-colors">Next: Submit Folder</button>
              )
            )
          ) : isAuditMemberReview ? (
            // Audit-member flow: next should go to Course Feedback review form (route uses folders/:folderId/review)
            <button onClick={() => navigate(`${basePath}/folders/${id}/review`)} className="px-6 py-3 bg-indigo-900 text-white rounded-full hover:bg-indigo-800 font-medium transition-colors">Next: Course Feedback</button>
          ) : (
            // For non-coordinator / non-audit-member pages: show the submit button if the current user can edit (not readOnly)
            // OR if this is a convener page showing a pending folder (convener should be able to move to submit)
            ((!readOnly) || (isConvenerReview && status && !new Set<string>(['SUBMITTED', 'UNDER_REVIEW_BY_COORDINATOR', 'APPROVED_COORDINATOR', 'UNDER_AUDIT', 'AUDIT_COMPLETED', 'SUBMITTED_TO_HOD', 'UNDER_REVIEW_BY_HOD', 'APPROVED_BY_HOD', 'COMPLETED']).has(status))) && (
              <button onClick={() => navigate(`${basePath}/folder/${id}/submit${isReviewContext ? '?review=1' : ''}`)} className="px-6 py-3 bg-indigo-900 text-white rounded-full hover:bg-indigo-800 font-medium transition-colors">Next: Submit Folder</button>
            )
          )}
        </div>

        {isReviewContext && status && new Set<string>(['SUBMITTED', 'UNDER_REVIEW_BY_COORDINATOR', 'APPROVED_COORDINATOR', 'UNDER_AUDIT', 'AUDIT_COMPLETED', 'SUBMITTED_TO_HOD', 'UNDER_REVIEW_BY_HOD', 'APPROVED_BY_HOD', 'COMPLETED']).has(status) && (
          <div className="mt-6">
            <CoordinatorFeedbackBox folderId={id} section="CLO_ASSESSMENT" />
          </div>
        )}

        {isAuditMemberReview && status && submittedStatuses.has(status) && (
          <AuditMemberFeedbackBox folderId={id} section="CLO_ASSESSMENT" />
        )}

      </div>
    </DashboardLayout>
  );
};

export default FolderCloAssessment;
