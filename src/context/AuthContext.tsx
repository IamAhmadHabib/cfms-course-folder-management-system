import React, { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { authAPI } from '../services/api';

// Define all possible roles
export type UserRole = 'ADMIN' | 'CONVENER' | 'COORDINATOR' | 'FACULTY' | 'SUPERVISOR' | 'EVALUATOR' | 'STUDENT' | 'HOD' | 'AUDIT_TEAM' | 'AUDIT_MEMBER';

interface User {
  id: number;
  cnic: string;
  email?: string;
  full_name: string;
  role: UserRole;
  roles?: UserRole[]; // Multiple roles support
  role_display: string;
  department?: number;
  department_name?: string;
  program?: number;
  program_name?: string;
  is_active: boolean;
  date_joined: string;
  profile_picture?: string | null;
}

interface AuthContextType {
  user: User | null;
  setUser: (user: User | null) => void;
  loading: boolean;
  login: (identifier: string, password: string, method?: 'cnic' | 'email') => Promise<void>;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
  // Multi-role support
  activeRole: UserRole | null;
  setActiveRole: (role: UserRole) => void;
  availableRoles: UserRole[];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Helper function to get role display name
export const getRoleDisplayName = (role: UserRole): string => {
  const displayNames: Record<UserRole, string> = {
    'ADMIN': 'Administrator',
    'CONVENER': 'Convener',
    'COORDINATOR': 'Coordinator',
    'FACULTY': 'Faculty',
    'SUPERVISOR': 'Supervisor',
    'EVALUATOR': 'Evaluator',
    'STUDENT': 'Student',
    'HOD': 'Head of Department',
    'AUDIT_TEAM': 'Audit Team',
    'AUDIT_MEMBER': 'Audit Member',
  };
  return displayNames[role] || role;
};

// Helper function to get role route prefix
export const getRoleRoutePrefix = (role: UserRole): string => {
  const routePrefixes: Record<UserRole, string> = {
    'ADMIN': 'admin',
    'CONVENER': 'convener',
    'COORDINATOR': 'coordinator',
    'FACULTY': 'faculty',
    'SUPERVISOR': 'supervisor',
    'EVALUATOR': 'evaluator',
    'STUDENT': 'student',
    'HOD': 'hod',
    'AUDIT_TEAM': 'evaluator',
    'AUDIT_MEMBER': 'audit-member',
  };
  return routePrefixes[role] || 'faculty';
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeRole, setActiveRoleState] = useState<UserRole | null>(null);

  // Derive available roles from user data
  const availableRoles: UserRole[] = user?.roles && user.roles.length > 0
    ? user.roles
    : user?.role
      ? [user.role]
      : [];

  // Set active role with persistence
  const setActiveRole = (role: UserRole) => {
    if (availableRoles.includes(role)) {
      setActiveRoleState(role);
      localStorage.setItem('activeRole', role);
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      // Check if user is already logged in
      const storedUser = localStorage.getItem('user');
      const storedActiveRole = localStorage.getItem('activeRole');
      const token = localStorage.getItem('access_token');

      if (storedUser) {
        // Optimistic load
        const parsedUser = JSON.parse(storedUser) as User;
        setUser(parsedUser);

        // Initial active role logic based on stored data
        const roles = parsedUser.roles && parsedUser.roles.length > 0
          ? parsedUser.roles
          : parsedUser.role
            ? [parsedUser.role]
            : [];

        if (storedActiveRole && roles.includes(storedActiveRole as UserRole)) {
          setActiveRoleState(storedActiveRole as UserRole);
        } else {
          // Default to PRIMARY role if available
          const defaultRole = parsedUser.role && roles.includes(parsedUser.role) ? parsedUser.role : roles[0];
          if (defaultRole) setActiveRoleState(defaultRole);
        }

        // Fetch fresh data if token exists
        if (token) {
          try {
            const response = await authAPI.getCurrentUser();
            const freshUser = response.data;
            setUser(freshUser);
            localStorage.setItem('user', JSON.stringify(freshUser));

            // Re-evaluate roles with fresh data
            const freshRoles = freshUser.roles && freshUser.roles.length > 0
              ? freshUser.roles
              : freshUser.role
                ? [freshUser.role]
                : [];

            // If currently active role is not in fresh roles, reset it? 
            // Or just ensure we pick up new roles (like COORDINATOR for HOD)
            // If new role is available, it will now be in `freshRoles` and `availableRoles` (derived)

            // Ensure activeRole is valid
            const currentActive = storedActiveRole as UserRole;
            if (currentActive && freshRoles.includes(currentActive)) {
              setActiveRoleState(currentActive);
            } else {
              // Default to PRIMARY role if available
              const defaultRole = freshUser.role && freshRoles.includes(freshUser.role) ? freshUser.role : freshRoles[0];
              if (defaultRole) setActiveRoleState(defaultRole);
            }

          } catch (err) {
            console.error('Failed to refresh user profile:', err);
            // Optionally logout if 401? API interceptor handles that usually.
          }
        }
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  const login = async (identifier: string, password: string, method: 'cnic' | 'email' = 'cnic') => {
    try {
      const payload = method === 'cnic' ? { cnic: identifier, password } : { email: identifier, password };
      const response = await authAPI.login(payload);
      const { user: userData, access, refresh } = response.data;

      localStorage.setItem('access_token', access);
      localStorage.setItem('refresh_token', refresh);
      localStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);

      // Set initial active role
      const roles = userData.roles && userData.roles.length > 0
        ? userData.roles
        : userData.role
          ? [userData.role]
          : [];

      if (roles.length > 0) {
        // Default to PRIMARY role if available
        const defaultRole = userData.role && roles.includes(userData.role) ? userData.role : roles[0];
        setActiveRoleState(defaultRole);
        localStorage.setItem('activeRole', defaultRole);
      }
    } catch (error) {
      throw error;
    }
  };

  const logout = async () => {
    try {
      const refreshToken = localStorage.getItem('refresh_token');
      if (refreshToken) {
        await authAPI.logout(refreshToken);
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('user');
      localStorage.removeItem('activeRole');
      setUser(null);
      setActiveRoleState(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        login,
        logout,
        isAuthenticated: !!user,
        activeRole: activeRole || (availableRoles.length > 0 ? availableRoles[0] : null),
        setActiveRole,
        availableRoles,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
