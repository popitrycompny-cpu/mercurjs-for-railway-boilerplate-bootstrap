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

// An observed Render Free startup took over 80 seconds; allow a bounded read.
// Bound the existing read, not credential POST/retry, and preserve the role gate.
export const MERCURY_READ_DEADLINE_MS = 105_000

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
