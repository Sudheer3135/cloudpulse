import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={<Compass className="size-4" />}
      title="Page not found"
      description="The page you are looking for does not exist or has moved."
      action={
        <ButtonLink to="/" size="sm">
          Go to dashboard
        </ButtonLink>
      }
    />
  );
}
