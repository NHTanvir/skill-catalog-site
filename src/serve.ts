import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

/** Resolve a URL path inside root, or null when it would leave it. */
export function safePath(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const base = resolve(root);
  const target = resolve(join(base, normalize(decoded)));
  return target === base || target.startsWith(base + sep) ? target : null;
}

export function serve(root: string, port: number, host = "127.0.0.1"): Server {
  return createServer((request, response) => {
    let target = safePath(root, request.url ?? "/");
    if (target && existsSync(target) && statSync(target).isDirectory())
      target = join(target, "index.html");
    if (!target || !existsSync(target) || !statSync(target).isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain" }).end("not found");
      return;
    }
    response
      .writeHead(200, {
        "Content-Type": TYPES[extname(target)] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      })
      .end(readFileSync(target));
  }).listen(port, host);
}
