const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Is a state-changing request coming from this app's own page?
 * Compares the browser's Origin with the Host the browser actually used. `request.url` is not used:
 * when the server listens on 127.0.0.1, Next.js reports it as "localhost", so the app opened at
 * http://127.0.0.1:3210 looked like another site. Loopback names on the same port count as the same machine.
 */
export function isSameOriginRequest(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true; // not sent by a browser page (e.g. curl, server-side fetch)
  let from: URL;
  try { from = new URL(origin); } catch { return false; }
  const host = request.headers.get("host") ?? new URL(request.url).host;
  let to: URL;
  try { to = new URL(`${from.protocol}//${host}`); } catch { return false; }
  if (from.host === to.host) return true;
  const port = (u: URL) => u.port || (u.protocol === "https:" ? "443" : "80");
  return LOOPBACK.has(from.hostname) && LOOPBACK.has(to.hostname) && port(from) === port(to);
}
