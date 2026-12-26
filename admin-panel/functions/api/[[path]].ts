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
