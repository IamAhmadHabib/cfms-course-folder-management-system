import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { AllocateCourseModal } from '../components/modals/AllocateCourseModal';
import { AddCourseModal } from '../components/modals/AddCourseModal';
import { useAuth } from '../context/AuthContext';
import { courseAllocationsAPI } from '../services/api';

export const CourseAllocation: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isAllocateCourseModalOpen, setIsAllocateCourseModalOpen] = useState(false);
  const [isAddCourseModalOpen, setIsAddCourseModalOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleAllocateCourse = async (data: any) => {
    try {
      console.log('Sending allocation data:', data);
      await courseAllocationsAPI.create(data);
      setMessage({ type: 'success', text: 'Course allocated successfully!' });
      setTimeout(() => setMessage(null), 5000);
    } catch (error: any) {
      console.error('Error allocating course:', error);
      console.error('Error response:', error.response?.data);
      const errorMsg = error.response?.data?.detail 
        || error.response?.data?.message 
        || error.response?.data?.non_field_errors?.[0]
        || JSON.stringify(error.response?.data || {})
        || 'Failed to allocate course. Please try again.';
      setMessage({ type: 'error', text: errorMsg });
      setTimeout(() => setMessage(null), 10000);
    }
  };

  return (
    <DashboardLayout 
      userName={user?.full_name || 'User'}
      userAvatar={user?.profile_picture || undefined}
    >
      <div className="p-6">
        {/* Success/Error Message */}
        {message && (
          <div className={`mb-4 p-4 rounded-lg ${
            message.type === 'success' 
              ? 'bg-green-50 border border-green-200 text-green-800' 
              : 'bg-red-50 border border-red-200 text-red-800'
          }`}>
            <p className="text-sm font-medium">{message.text}</p>
          </div>
        )}

        {/* Three Sections in One Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* View Courses Section */}
          <div className="bg-gradient-to-r from-primary to-primary-dark rounded-lg p-6 text-white">
            <h2 className="text-xl font-bold mb-4">View Courses</h2>
            <button 
              onClick={() => navigate('/courses/view')}
              className="bg-coral text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-coral-dark transition-colors"
            >
              View Courses
            </button>
          </div>

          {/* Create Course Section */}
          <div className="bg-gradient-to-r from-primary to-primary-dark rounded-lg p-6 text-white">
            <h2 className="text-xl font-bold mb-4">Create Course</h2>
            <button 
              onClick={() => setIsAddCourseModalOpen(true)}
              className="bg-coral text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-coral-dark transition-colors"
            >
              Create Course
            </button>
          </div>

          {/* Allocate Courses Section */}
          <div className="bg-gradient-to-r from-primary to-primary-dark rounded-lg p-6 text-white">
            <h2 className="text-xl font-bold mb-4">Allocate Courses</h2>
            <button 
              onClick={() => setIsAllocateCourseModalOpen(true)}
              className="bg-coral text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-coral-dark transition-colors"
            >
              Allocate
            </button>
          </div>
        </div>

        {/* View Allocations Section */}
        <div className="mt-6 bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-gray-800">Manage Allocations</h2>
              <p className="text-sm text-gray-600 mt-1">View all course allocations and manage them</p>
            </div>
            <button 
              onClick={() => navigate('/courses/allocations')}
              className="bg-primary text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-primary-dark transition-colors"
            >
              View All Allocations
            </button>
          </div>
        </div>
      </div>

      {/* Add Course Modal */}
      <AddCourseModal
        isOpen={isAddCourseModalOpen}
        onClose={() => setIsAddCourseModalOpen(false)}
        onSuccess={() => {
          // Optionally navigate to view courses or refresh
          navigate('/courses/view');
        }}
      />

      {/* Allocate Course Modal */}
      <AllocateCourseModal
        isOpen={isAllocateCourseModalOpen}
        onClose={() => setIsAllocateCourseModalOpen(false)}
        onSubmit={handleAllocateCourse}
      />
    </DashboardLayout>
  );
};
