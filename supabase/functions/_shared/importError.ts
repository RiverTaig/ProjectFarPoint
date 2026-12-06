// PostgREST errors are plain objects, not instances of Error.
export function importErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    const code = 'code' in error ? (error as { code?: unknown }).code : null;
    if (typeof message === 'string' && message.trim()) {
      return `${message.trim()}${typeof code === 'string' && code.trim() ? ` (${code.trim()})` : ''}`;
    }
  }
  return 'Unexpected import error. Check the Supabase Edge Function logs for details.';
}
