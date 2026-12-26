import {getActor, handleAuth, json} from "./auth.js";
import {handleApi} from "./api.js";

function secureHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Content-Security-Policy", "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob:; worker-src 'self' blob:");
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

export function createWorker(serveAsset) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      try {
        const pathname = url.pathname;
        if (pathname === "/health") return secureHeaders(json({ok: true}));
        if (pathname.startsWith("/api/")) {
          if (!env.DB) return secureHeaders(json({error: "EventFlow storage is unavailable."}, 503));
          const publicPath = pathname.startsWith("/api/public/") || pathname.startsWith("/api/pass/");
          const origin = request.headers.get("origin");
          const mutation = !["GET", "HEAD", "OPTIONS"].includes(request.method);
          if (mutation && ((origin && origin !== url.origin) || request.headers.get("sec-fetch-site") === "cross-site")) {
            return secureHeaders(json({error: "Open the request from EventFlow."}, 403));
          }
          const actor = publicPath ? null : await getActor(request, env);
          const auth = publicPath ? null : await handleAuth(request, env, actor, pathname);
          if (auth) return secureHeaders(auth);
          if (!publicPath && !actor) return secureHeaders(json({error: "Sign in to access EventFlow."}, 401));
          if (pathname === "/api/delivery/status" && request.method === "GET") {
            if (actor?.role !== "owner") return secureHeaders(json({error: "Only the platform owner can view delivery settings."}, 403));
            return secureHeaders(json({emailConfigured: Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim())}));
          }
          return secureHeaders(await handleApi(request, env, actor, ctx) || json({error: "Endpoint not found."}, 404));
        }
        if (request.method !== "GET" && request.method !== "HEAD") {
          return secureHeaders(json({error: "Method not allowed."}, 405));
        }
        const asset = await serveAsset(pathname.startsWith("/assets/") ? pathname : "/index.html");
        if (!asset) return secureHeaders(json({error: "File not found."}, 404));
        return secureHeaders(new Response(request.method === "HEAD" ? null : asset.body, {
          headers: {"Content-Type": asset.type, "Cache-Control": /\.(webp|png|jpg|woff2|svg)$/.test(pathname) ? "public, max-age=3600" : "no-cache"}
        }));
      } catch (error) {
        console.error("EventFlow request failed", url.pathname.split("/").slice(0, 3).join("/"), error?.name, error?.message?.split("\n")[0]);
        return secureHeaders(json({error: "EventFlow couldn’t complete this request. Try again in a moment."}, 500));
      }
    }
  };
}
