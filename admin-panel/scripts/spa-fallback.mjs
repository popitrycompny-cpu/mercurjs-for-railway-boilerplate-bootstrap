// Render static sites serve 404 for unknown paths. The admin panel is a
// single-page app, so a refresh on /login or /orders would break.
// This copies the built index.html into each top-level route folder.
import { mkdir, copyFile, access } from "node:fs/promises"
import { constants } from "node:fs"
import path from "node:path"

const dist = path.resolve(process.cwd(), "dist")
const indexFile = path.join(dist, "index.html")

const routes = [
  "login",
  // Popitry is the real integrated control-center route. Render static sites
  // need an index fallback folder so direct navigation and browser refresh work.
  "popitry",
  "orders",
  "products",
  "customers",
  "sellers",
  "promotions",
  "commission",
  "categories",
  "collections",
  "settings",
  "profile",
]

await access(indexFile, constants.R_OK)

for (const route of routes) {
  const dir = path.join(dist, route)
  await mkdir(dir, { recursive: true })
  await copyFile(indexFile, path.join(dir, "index.html"))
}

console.log(`spa-fallback: wrote ${routes.length} route folders`)
