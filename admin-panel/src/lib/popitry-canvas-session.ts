const CANVAS_URL = "https://popitry-canvas-studio.pages.dev/"

export function canvasLaunchUrl(session: { token?: string; expiresIn?: number }): string {
  if (typeof session.token !== "string" || !/^canvas\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]{40,}$/.test(session.token)
      || !Number.isFinite(session.expiresIn) || Number(session.expiresIn) <= 0 || Number(session.expiresIn) > 1800) {
    throw new Error("Geçerli süreli Mercury editör oturumu alınamadı.")
  }
  const url = new URL(CANVAS_URL)
  url.hash = new URLSearchParams({ token: session.token }).toString()
  return url.href
}
