import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: Array<'ADMIN' | 'CONVENER' | 'COORDINATOR' | 'SUPERVISOR' | 'EVALUATOR' | 'STUDENT' | 'FACULTY' | 'HOD' | 'AUDIT_TEAM' | 'AUDIT_MEMBER'>;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { user, loading, activeRole, availableRoles } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Multi-role support: Check if the activeRole OR any of the user's roles match the allowed roles
  if (allowedRoles) {
    // First, check if activeRole is allowed (this is what user is currently using)
    const currentRole = activeRole || user.role;
    const isCurrentRoleAllowed = allowedRoles.some(
      role => role.toUpperCase() === currentRole.trim().toUpperCase()
    );

    // Also check if user has ANY of the allowed roles in their roles array
    const hasAllowedRole = availableRoles.some(userRole =>
      allowedRoles.some(allowedRole =>
        allowedRole.toUpperCase() === userRole.trim().toUpperCase()
      )
    );

    // If the active role is allowed, or the user has the role and just needs to switch, allow access
    if (!isCurrentRoleAllowed && !hasAllowedRole) {
      return <Navigate to="/unauthorized" replace />;
    }
  }

  return <>{children}</>;
};
