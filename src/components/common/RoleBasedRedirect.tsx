import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth, getRoleRoutePrefix, type UserRole } from '../../context/AuthContext';

/**
 * RoleBasedRedirect Component
 * Automatically redirects users to their role-specific dashboard
 * Uses activeRole for multi-role support
 */
export const RoleBasedRedirect: React.FC = () => {
  const { user, loading, activeRole } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#F4F7FE' }}>
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  // If not logged in, redirect to login
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Use activeRole for multi-role support, fallback to user.role
  const roleToUse = activeRole || user.role;
  const routePrefix = getRoleRoutePrefix(roleToUse);

  return <Navigate to={`/${routePrefix}/dashboard`} replace />;
};

/**
 * Hook to get the dashboard path for a user's active role
 */
export const useDashboardPath = (): string => {
  const { user, activeRole } = useAuth();

  if (!user) return '/login';

  const roleToUse = activeRole || user.role;
  const routePrefix = getRoleRoutePrefix(roleToUse);

  return `/${routePrefix}/dashboard`;
};

/**
 * Hook to get the profile path for a user's active role
 */
export const useProfilePath = (): string => {
  const { user, activeRole } = useAuth();

  if (!user) return '/login';

  const roleToUse = activeRole || user.role;
  const routePrefix = getRoleRoutePrefix(roleToUse);

  return `/${routePrefix}/profile`;
};

/**
 * Hook to get the current role's route prefix
 */
export const useRolePrefix = (): string => {
  const { user, activeRole } = useAuth();

  if (!user) return 'faculty';

  const roleToUse = activeRole || user.role;
  return getRoleRoutePrefix(roleToUse);
};
