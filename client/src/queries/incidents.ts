import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { Incident, IncidentSeverity, IncidentStatus, IncidentSummary, Paginated } from '@/lib/types';
import { invalidateOperationalData } from './invalidate';

export interface IncidentFilters {
  status?: IncidentStatus | 'active' | '';
  severity?: IncidentSeverity | '';
  serviceId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export function useIncidents(filters: IncidentFilters) {
  return useQuery({
    queryKey: ['incidents', filters],
    queryFn: () => api.get<Paginated<IncidentSummary>>(`/incidents${qs({ ...filters })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
}

export function useIncident(id: string) {
  return useQuery({
    queryKey: ['incident', id],
    queryFn: async () => (await api.get<{ data: Incident }>(`/incidents/${id}`)).data,
    refetchInterval: 10_000,
  });
}

export function useCreateIncident() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; description: string; serviceId: string; severity: IncidentSeverity }) =>
      api.post<{ data: Incident }>('/incidents', input),
    onSuccess: () => invalidateOperationalData(client),
  });
}

export function useChangeIncidentStatus(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { status: IncidentStatus; note?: string }) => api.patch<{ data: Incident }>(`/incidents/${id}/status`, input),
    onSuccess: () => invalidateOperationalData(client),
  });
}

export function useAddIncidentNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (message: string) => api.post<{ data: Incident }>(`/incidents/${id}/notes`, { message }),
    onSuccess: ({ data }) =>
      client.setQueryData(['incident', id], (old: Incident | undefined) => (old ? { ...old, timeline: data.timeline } : old)),
  });
}

/** Mirrors the server's state machine so the UI only offers valid next steps (the server still enforces it). */
export const NEXT_STATUSES: Record<IncidentStatus, IncidentStatus[]> = {
  open: ['acknowledged', 'investigating'],
  acknowledged: ['investigating', 'resolved'],
  investigating: ['resolved'],
  resolved: [],
};
