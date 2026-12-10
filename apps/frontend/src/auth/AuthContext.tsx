import type { AuthenticatedSession, Role } from '@checador/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { getCurrentSession } from '../api/auth';

interface AuthContextValue {
  session: AuthenticatedSession | null;
  isLoading: boolean;
  expired: boolean;
  setSession: (session: AuthenticatedSession | null) => void;
  clearExpired: () => void;
  hasRole: (role: Role) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [expired, setExpired] = useState(false);
  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: getCurrentSession,
    retry: false,
  });

  useEffect(() => {
    const onExpired = () => {
      setExpired(true);
      queryClient.setQueryData(['auth', 'session'], null);
    };
    window.addEventListener('checador:session-expired', onExpired);
    return () => window.removeEventListener('checador:session-expired', onExpired);
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: sessionQuery.data ?? null,
      isLoading: sessionQuery.isLoading,
      expired,
      setSession: (session) => {
        setExpired(false);
        queryClient.setQueryData(['auth', 'session'], session);
      },
      clearExpired: () => setExpired(false),
      hasRole: (role) => sessionQuery.data?.user.roles.includes(role) ?? false,
    }),
    [expired, queryClient, sessionQuery.data, sessionQuery.isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) throw new Error('AuthProvider no está disponible.');
  return context;
}
