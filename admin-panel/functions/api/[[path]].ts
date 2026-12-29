type ProxyEnv = { MEDUSA_BACKEND_ORIGIN?: string }

export async function onRequest(context: {
  request: Request
  env: ProxyEnv
}): Promise<Response> {
  const { request, env } = context
  const incoming = new URL(request.url)
  const upstream = String(env.MEDUSA_BACKEND_ORIGIN || "https://popitry-mercur-api.onrender.com").replace(/\/+$/, "")
  const path = incoming.pathname.replace(/^\/api(?=\/|$)/, "") || "/"
  const target = upstream + path + incoming.search

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    })
  }

  const headers = new Headers(request.headers)
  for (const name of ["host", "origin", "referer", "content-length", "accept-encoding"]) {
    headers.delete(name)
  }
  headers.set("x-forwarded-host", incoming.host)
  headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""))

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: "manual",
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body
  }

  const response = await fetch(target, init)
  // Render's free-tier spin-up page can return HTTP 200 HTML. These two
  // existing JSON-only GET routes must not expose it as a successful session
  // or health check. Do not change auth denials, POSTs or other API traffic.
  if (request.method === "GET" &&
      (path === "/health" || path === "/admin/users/me") &&
      new URL(upstream).hostname === "popitry-mercur-api.onrender.com" &&
      (response.status === 200 || response.status === 503) &&
      /(?:text\/html|application\/xhtml\+xml)/i.test(response.headers.get("content-type") || "")) {
    return new Response(JSON.stringify({message: "MERCURY_UPSTREAM_NOT_READY"}), {
      status: 503,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "retry-after": "30",
        "x-popitry-mercury-unready": "1",
      },
    })
  }
  const responseHeaders = new Headers(response.headers)
  responseHeaders.delete("access-control-allow-origin")
  responseHeaders.delete("access-control-allow-credentials")
  responseHeaders.set("cache-control", "no-store")

  const location = responseHeaders.get("location")
  if (location) {
    try {
      const redirect = new URL(location, upstream)
      if (redirect.origin === upstream) {
        responseHeaders.set("location", "/api" + redirect.pathname + redirect.search + redirect.hash)
      }
    } catch {
      // Keep non-URL Location headers unchanged.
    }
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  })
}
