import React, { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { HeroBanner } from '../components/common/HeroBanner';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { useAuth } from '../context/AuthContext';
import { courseFoldersAPI } from '../services/api';
import type { AxiosError } from 'axios';
import { RotateCcw, CheckCircle, XCircle, Eye, FileCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface FolderItem {
    id: number;
    course_details?: { code?: string; title?: string };
    faculty_details?: { user_details?: { full_name?: string } };
    faculty_name?: string;
    term_name?: string;
    department_name?: string;
    program_name?: string | null;
    status: string;
    submitted_at?: string | null;
    hod_reviewed_at?: string | null;
    section?: string;
}

const HODReview: React.FC = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [folders, setFolders] = useState<FolderItem[]>([]);
    const [processedFolders, setProcessedFolders] = useState<FolderItem[]>([]);
    const [revertingId, setRevertingId] = useState<number | null>(null);
    const [loadingProcessed, setLoadingProcessed] = useState(false);

    const load = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const params: Record<string, string | number> = { status: 'SUBMITTED_TO_HOD' };
            if (user?.department) params.department = user.department;

            const res = await courseFoldersAPI.getAll(params);
            const data = Array.isArray(res.data) ? res.data : res.data.results || [];
            setFolders(data);
        } catch (e) {
            const err = e as AxiosError<{ error?: string }>;
            setError(err.response?.data?.error || 'Failed to load folders awaiting approval');
        } finally {
            setLoading(false);
        }
    }, [user?.department]);

    const loadProcessed = useCallback(async () => {
        try {
            setLoadingProcessed(true);
            const params: Record<string, string | number> = {};
            if (user?.department) params.department = user.department;

            const res = await courseFoldersAPI.getAll(params);
            const data = Array.isArray(res.data) ? res.data : res.data.results || [];
            // Filter to only show approved/rejected by HOD
            const processed = data.filter((f: any) =>
                ['APPROVED_BY_HOD', 'REJECTED_BY_HOD'].includes(f.status)
            );
            setProcessedFolders(processed);
        } catch (e) {
            console.error('Failed to load processed folders', e);
        } finally {
            setLoadingProcessed(false);
        }
    }, [user?.department]);

    useEffect(() => { load(); loadProcessed(); }, [load, loadProcessed]);

    const handleReview = (id: number) => {
        navigate(`/hod/folder/${id}/decision`);
    };

    const revertDecision = async (id: number) => {
        if (!confirm('Are you sure you want to re-evaluate this folder? This will move it back to "Awaiting Final Approval".')) {
            return;
        }
        try {
            setRevertingId(id);
            await courseFoldersAPI.revertDecision(id, { notes: 'HOD requested re-evaluation' });
            await load();
            await loadProcessed();
        } catch (e) {
            const err = e as AxiosError<{ error?: string }>;
            setError(err.response?.data?.error || 'Failed to revert decision');
        } finally {
            setRevertingId(null);
        }
    };

    const layoutUserName = user?.full_name || 'HOD';
    const layoutUserAvatar = user?.profile_picture || undefined;

    return (
        <DashboardLayout userRole="hod" userName={layoutUserName} userAvatar={layoutUserAvatar}>
            <div className="p-6 space-y-6">
                <HeroBanner
                    title="Consolidated Review Center"
                    subtitle="Manage pending approvals and review past decisions in one place."
                    rounded
                />

                <Card>
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-gray-800">Awaiting Final Approval</h2>
                        <Button variant="secondary" onClick={() => { load(); loadProcessed(); }}>Refresh</Button>
                    </div>

                    {error && <div className="mb-4 p-3 bg-red-100 text-red-700 border border-red-300 rounded">{error}</div>}

                    {loading ? (
                        <div className="py-10 text-center text-gray-600 font-medium">Loading folders...</div>
                    ) : folders.length === 0 ? (
                        <div className="py-10 text-center text-gray-500 bg-gray-50 rounded-lg border border-dashed">
                            <CheckCircle className="w-12 h-12 text-green-200 mx-auto mb-2" />
                            No folders awaiting final approval.
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {folders.map((f) => (
                                <div key={f.id} className="border rounded-lg p-4 bg-white shadow-sm hover:border-indigo-200 transition-colors">
                                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="bg-indigo-50 text-indigo-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider">
                                                    Section {f.section}
                                                </span>
                                                <div className="text-gray-900 font-bold text-lg">
                                                    {f.course_details?.code ? `${f.course_details.code}: ` : ''}{f.course_details?.title || 'Untitled Course'}
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-gray-600 mt-2">
                                                <div className="flex items-center">
                                                    <span className="font-medium mr-2">Faculty:</span> {f.faculty_name || 'Unknown'}
                                                </div>
                                                <div className="flex items-center">
                                                    <span className="font-medium mr-2">Program:</span> {f.program_name || 'N/A'}
                                                </div>
                                                <div className="flex items-center">
                                                    <span className="font-medium mr-2">Term:</span> {f.term_name || 'N/A'}
                                                </div>
                                                <div className="flex items-center">
                                                    <span className="font-medium mr-2">Submitted:</span> {f.submitted_at ? new Date(f.submitted_at).toLocaleDateString() : 'N/A'}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <Button
                                                variant="secondary"
                                                onClick={() => navigate(`/hod/folder/${f.id}/title-page`)}
                                                className="flex items-center"
                                            >
                                                <Eye className="w-4 h-4 mr-2" />
                                                View
                                            </Button>
                                            <Button
                                                variant="primary"
                                                onClick={() => handleReview(f.id)}
                                                className="flex items-center bg-indigo-600 hover:bg-indigo-700"
                                            >
                                                <FileCheck className="w-4 h-4 mr-2" />
                                                Review & Decide
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>

                {/* Recently Processed - Action Center */}
                <Card>
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h2 className="text-lg font-semibold text-gray-800">Recently Processed</h2>
                            <p className="text-sm text-gray-500">History of your decisions. You can revert these to "Pending" if needed.</p>
                        </div>
                    </div>

                    {loadingProcessed ? (
                        <div className="py-6 text-center text-gray-600">Loading history...</div>
                    ) : processedFolders.length === 0 ? (
                        <div className="py-6 text-center text-gray-500 italic bg-gray-50 rounded-lg border border-dashed">
                            No recently processed folders found.
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {processedFolders.map((f) => (
                                <div key={f.id} className="border rounded-lg p-4 bg-gray-50 flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-l-4 shadow-sm" style={{ borderLeftColor: f.status === 'APPROVED_BY_HOD' ? '#10b981' : '#f59e0b' }}>
                                    <div className="flex items-center gap-4">
                                        <div className={`p-2 rounded-full ${f.status === 'APPROVED_BY_HOD' ? 'bg-green-100' : 'bg-amber-100'}`}>
                                            {f.status === 'APPROVED_BY_HOD' ? (
                                                <CheckCircle className="w-6 h-6 text-green-600" />
                                            ) : (
                                                <XCircle className="w-6 h-6 text-amber-600" />
                                            )}
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${f.status === 'APPROVED_BY_HOD' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                                    {f.status === 'APPROVED_BY_HOD' ? 'APPROVED' : 'REJECTED'}
                                                </span>
                                                <div className="text-gray-900 font-bold">
                                                    {f.course_details?.code ? `${f.course_details.code}: ` : ''}{f.course_details?.title || 'Course'}
                                                </div>
                                            </div>
                                            <div className="text-gray-500 text-xs mt-1">
                                                Faculty: {f.faculty_name || 'Unknown'} • Section {f.section} • Processed on {f.hod_reviewed_at ? new Date(f.hod_reviewed_at).toLocaleDateString() : 'N/A'}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="secondary"
                                            onClick={() => navigate(`/hod/folder/${f.id}/title-page`)}
                                            className="text-gray-600"
                                        >
                                            View
                                        </Button>
                                        <Button
                                            variant="primary"
                                            onClick={() => revertDecision(f.id)}
                                            disabled={revertingId === f.id}
                                            className="flex items-center bg-indigo-600 border border-indigo-600 text-white hover:bg-white hover:text-indigo-600 transition-all duration-200 shadow-sm"
                                        >
                                            <RotateCcw className="w-4 h-4 mr-2" />
                                            <span>{revertingId === f.id ? 'Undoing...' : 'Undo Decision'}</span>
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            </div>
        </DashboardLayout>
    );
};

export default HODReview;
