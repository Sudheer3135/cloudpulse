import { twMerge } from 'tailwind-merge';

/**
 * Join class names, skipping falsy values: cn('a', cond && 'b').
 * twMerge resolves Tailwind conflicts so the LAST class wins (cn('w-full', 'w-auto') -> 'w-auto');
 * without it, the winner depends on CSS source order and overrides silently fail.
 */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return twMerge(classes.filter(Boolean).join(' '));
}
