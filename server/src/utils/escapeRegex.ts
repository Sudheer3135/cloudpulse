/** Escape user text so it is matched literally inside a RegExp (prevents regex injection / ReDoS). */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
