import React, { useMemo, useState } from 'react';
import { authAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (userId: number) => void;
}

export const AddAuditMemberModal: React.FC<Props> = ({ isOpen, onClose, onCreated }) => {
  const { user } = useAuth();
  const [fullName, setFullName] = useState('');
  const [cnic, setCnic] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const departmentId = user?.department || undefined;

  const canSubmit = useMemo(() => {
    return fullName.trim().length > 0 && cnic.trim().length === 13 && password.length >= 8;
  }, [fullName, cnic, password]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setError(null);
    setLoading(true);
    try {
      const res = await authAPI.register({
        full_name: fullName.trim(),
        cnic: cnic.trim(),
        email: email || undefined,
        password,
        password_confirm: password,
        role: 'AUDIT_MEMBER',
        department: departmentId,
      });
      const newUserId = res.data?.user?.id;
      setSuccess('Audit member created successfully');
      if (onCreated && newUserId) onCreated(newUserId);
      setTimeout(() => {
        setSuccess(null);
        onClose();
        setFullName(''); setCnic(''); setEmail(''); setPassword('');
      }, 1000);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.response?.data?.cnic?.[0] || err?.response?.data?.email?.[0] || err?.response?.data?.password?.[0] || 'Failed to create audit member';
      setError(String(msg));
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl w-full max-w-lg shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">Create Audit Member</h2>
          <button onClick={onClose} className="text-gray-600 hover:text-gray-900">✕</button>
        </div>

        {departmentId === undefined && (
          <div className="mb-4 p-3 rounded bg-amber-50 text-amber-800 border border-amber-200 text-sm">
            Note: Your profile has no department set. The member will be created without department.
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input
              type="text"
              className="w-full border rounded px-3 py-2"
              placeholder="e.g., Ayesha Khan"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">CNIC (13 digits)</label>
            <input
              type="text"
              maxLength={13}
              className="w-full border rounded px-3 py-2"
              placeholder="3110223344556"
              value={cnic}
              onChange={(e) => setCnic(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email (optional)</label>
            <input
              type="email"
              className="w-full border rounded px-3 py-2"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input
              type="password"
              className="w-full border rounded px-3 py-2"
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div className="p-3 bg-red-100 border border-red-300 text-red-700 rounded">{error}</div>
          )}
          {success && (
            <div className="p-3 bg-green-100 border border-green-300 text-green-700 rounded">{success}</div>
          )}

          <div className="flex justify-end gap-3">
            <button className="px-4 py-2 border rounded hover:bg-gray-50" onClick={onClose} disabled={loading}>Cancel</button>
            <button
              className="px-4 py-2 rounded bg-purple-600 text-white disabled:opacity-50"
              disabled={!canSubmit || loading}
              onClick={handleSubmit}
            >
              {loading ? 'Creating…' : 'Create Member'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddAuditMemberModal;