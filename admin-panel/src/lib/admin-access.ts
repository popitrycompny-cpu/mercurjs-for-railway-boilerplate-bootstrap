// Keep backend availability distinct from authentication. A network failure
// must not be reported as an invalid password or unlock protected content.
function httpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return undefined
  }
  return typeof error.status === "number" ? error.status : undefined
}

export function adminAccessState({
  isPending,
  hasUser,
  error,
}: {
  isPending: boolean
  hasUser: boolean
  error?: unknown
}): "checking" | "sign-in" | "unavailable" | "ready" {
  if (isPending) return "checking"
  if (error) {
    const status = httpStatus(error)
    return status === 401 || status === 403 ? "sign-in" : "unavailable"
  }
  return hasUser ? "ready" : "unavailable"
}

export function classifyAdminLoginError(
  error: unknown
): "credentials" | "forbidden" | "rate-limited" | "rejected" | "unavailable" {
  const status = httpStatus(error)
  if (status === 401) return "credentials"
  if (status === 403) return "forbidden"
  if (status === 429) return "rate-limited"
  return status && status >= 400 && status < 500 ? "rejected" : "unavailable"
}

// Observed Render Free startup took about 115 seconds; allow a bounded read.
// Bound the existing read, not credential POST/retry, and preserve the role gate.
export const MERCURY_READ_DEADLINE_MS = 150_000

// The Medusa SDK's normal read preserves its existing auth transport. Bound
// the UI's wait; never retry a credential POST or issue a token ourselves.
// A late response to this read cannot transition the settled promise.
export async function withAdminSessionDeadline<T>(
  request: Promise<T>,
  deadlineMs = MERCURY_READ_DEADLINE_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Admin session check timed out")), deadlineMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

// Only the Pages proxy's explicit non-JSON Render response is retryable.
// Do not retry credentials, 401/403, throttled requests, network errors or
// generic upstream failures. A user-initiated read can make at most 5 attempts
// 30 seconds apart within the single 150-second deadline. No keepalive.
export const MERCURY_UPSTREAM_NOT_READY = "MERCURY_UPSTREAM_NOT_READY"
export async function withAdminAvailabilityRead<T>(
  read: () => Promise<T>,
  signal?: AbortSignal,
  deadlineMs = MERCURY_READ_DEADLINE_MS,
  retryDelayMs = 30_000,
): Promise<T> {
  let stopped = false
  let wake: (() => void) | undefined
  let rejectCancelled: (error: Error) => void = () => {}
  const cancellation = new Promise<never>((_, reject) => { rejectCancelled = reject })
  const onAbort = () => {
    stopped = true
    rejectCancelled(new Error("Admin session check cancelled"))
    wake?.()
  }
  signal?.addEventListener("abort", onAbort, {once: true})
  if (signal?.aborted) onAbort()
  const run = async (): Promise<T> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (stopped || signal?.aborted) throw new Error("Admin session check cancelled")
      try {
        return await read()
      } catch (error) {
        if (stopped || signal?.aborted || attempt === 4 ||
            httpStatus(error) !== 503 ||
            !(error instanceof Error) ||
            error.message !== MERCURY_UPSTREAM_NOT_READY) throw error
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => { wake = undefined; resolve() }, retryDelayMs)
          wake = () => { clearTimeout(timer); wake = undefined; resolve() }
        })
      }
    }
    throw new Error("Admin session check timed out")
  }
  try {
    return await withAdminSessionDeadline(Promise.race([run(), cancellation]), deadlineMs)
  } finally {
    stopped = true
    wake?.()
    signal?.removeEventListener("abort", onAbort)
  }
}
