import type { QueryClient } from '@tanstack/react-query';

/**
 * A change to a service or incident can affect counts and lists almost everywhere
 * (dashboard tiles, service status, incident lists, activity feed), so refresh all of them.
 */
export function invalidateOperationalData(client: QueryClient) {
  return Promise.all(
    ['services', 'service', 'incidents', 'incident', 'dashboard', 'activity', 'simulation'].map((key) =>
      client.invalidateQueries({ queryKey: [key] }),
    ),
  );
}
