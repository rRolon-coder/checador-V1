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
  const [restoringSession, setRestoringSession] = useState(false);
  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: getCurrentSession,
    retry: false,
  });

  useEffect(() => {
    const clearPrivateQueries = () => {
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      });
    };
    const onExpired = () => {
      setExpired(true);
      queryClient.setQueryData(['auth', 'session'], null);
      clearPrivateQueries();
    };
    window.addEventListener('checador:session-expired', onExpired);
    return () => window.removeEventListener('checador:session-expired', onExpired);
  }, [queryClient]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;

      // A BFCache restore does not remount React or rerun the initial session
      // query. Keep private routes hidden until the cookie is checked again.
      setRestoringSession(true);
      void sessionQuery.refetch()
        .then(({ data }) => {
          if (data !== null) return;
          queryClient.setQueryData(['auth', 'session'], null);
          queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
          setExpired(false);
        })
        .catch(() => {
          queryClient.setQueryData(['auth', 'session'], null);
          queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
          setExpired(false);
        })
        .finally(() => setRestoringSession(false));
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [queryClient, sessionQuery.refetch]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: sessionQuery.data ?? null,
      isLoading: sessionQuery.isLoading || restoringSession,
      expired,
      setSession: (session) => {
        setExpired(false);
        if (session === null) {
          queryClient.removeQueries({
            predicate: (query) => query.queryKey[0] !== 'auth',
          });
        }
        queryClient.setQueryData(['auth', 'session'], session);
      },
      clearExpired: () => setExpired(false),
      hasRole: (role) => sessionQuery.data?.user.roles.includes(role) ?? false,
    }),
    [expired, queryClient, restoringSession, sessionQuery.data, sessionQuery.isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) throw new Error('AuthProvider no está disponible.');
  return context;
}
