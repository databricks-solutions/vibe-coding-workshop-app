/** The write endpoints answer HTTP 200 with `{ success: false }` when the store did not save; fetch only throws on non-2xx. */
export function writeDidNotSave(response: { success?: boolean } | null | undefined): boolean {
  return response?.success === false;
}

/** Bootstrap probe: only a definite "not configured" or "not reachable" counts. null/undefined (unknown, e.g. a slow cold start) does not. */
export function storeUnavailable(status: { configured?: boolean; reachable?: boolean | null }): boolean {
  return status.configured === false || status.reachable === false;
}
