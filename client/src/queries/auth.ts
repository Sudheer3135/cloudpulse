import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { User } from '@/lib/types';

export const meKey = ['auth', 'me'] as const;

/** The signed-in user, or null when there is no valid session. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async () => {
      try {
        return (await api.get<{ data: User }>('/auth/me')).data;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: Infinity,
    retry: false,
  });
}

/** What the server allows on the sign-in pages (for now: whether self-registration is open). */
export function useAuthOptions() {
  return useQuery({
    queryKey: ['auth', 'options'],
    queryFn: async () => (await api.get<{ data: { registration: boolean } }>('/auth/options')).data,
    staleTime: Infinity,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) => api.post<{ data: User }>('/auth/login', input),
    onSuccess: ({ data }) => client.setQueryData(meKey, data),
  });
}

export function useRegister() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; email: string; password: string }) => api.post<{ data: User }>('/auth/register', input),
    onSuccess: ({ data }) => client.setQueryData(meKey, data),
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>('/auth/logout'),
    onSettled: () => {
      // Drop every cached response so the next user never sees the previous user's data.
      client.clear();
      client.setQueryData(meKey, null);
    },
  });
}
