// One deadline covers all Supabase calls made by this request-scoped client.
// Do not automatically retry signups: a lost response could otherwise create
// a second anonymous account. The caller can explicitly retry with its cookies.
export function createSupabaseFetch(timeoutMs = 12000): typeof fetch {
  const deadline = AbortSignal.timeout(timeoutMs);
  return (input, init = {}) => {
    const callerSignal = init.signal ?? (input instanceof Request ? input.signal : undefined);
    return fetch(input, {
      ...init,
      cache: "no-store",
      signal: callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline,
    });
  };
}
