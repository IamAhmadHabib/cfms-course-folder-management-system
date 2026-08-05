import React from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { FolderCheck } from 'lucide-react';

export const FacultyCompletedFolder: React.FC = () => {
  const { user } = useAuth();
  const layoutUserRole = user?.role === 'COORDINATOR' ? 'coordinator' : user?.role === 'CONVENER' ? 'convener' : 'faculty';

  return (
    <DashboardLayout userAvatar={user?.profile_picture || undefined} userRole={layoutUserRole}>
      <div className="p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-800">Completed Folders</h1>
          <p className="text-gray-600 mt-2">View all your completed course folders</p>
        </div>

        <div className="bg-white rounded-lg shadow-md p-12 text-center">
          <FolderCheck className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-gray-700 mb-2">No Completed Folders</h3>
          <p className="text-gray-500">Your completed folders will appear here.</p>
        </div>
      </div>
    </DashboardLayout>
  );
};
