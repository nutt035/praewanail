import "server-only";

import type { NextRequest } from "next/server";

type RateEntry = { count: number; resetAt: number };

const rateEntries = new Map<string, RateEntry>();

export function requestIp(request: Request): string {
  return request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown";
}

function getAllowedHosts(request: NextRequest): string[] {
  const forwardedHost = request.headers.get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const requestHost = request.headers.get("host")?.toLowerCase();
  let configuredHost: string | null = null;
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    try {
      configuredHost = new URL(process.env.NEXT_PUBLIC_SITE_URL).host.toLowerCase();
    } catch {
      configuredHost = null;
    }
  }

  return [
    forwardedHost,
    requestHost,
    request.nextUrl.host.toLowerCase(),
    configuredHost,
  ].filter((host): host is string => Boolean(host));
}

export function hasSameOrigin(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "same-origin") return true;

  const allowedHosts = getAllowedHosts(request);
  const origin = request.headers.get("origin");
  if (origin && origin !== "null") {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return allowedHosts.includes(originHost);
    } catch {
      return false;
    }
  }

  // Fallback for mobile in-app browsers (LINE / IG / FB) that omit Origin or send "null"
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return allowedHosts.includes(refererHost);
    } catch {
      return false;
    }
  }

  return false;
}

export function takeRateLimit(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const key = `${scope}:${requestIp(request)}`;
  const current = rateEntries.get(key);

  if (!current || current.resetAt <= now) {
    rateEntries.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
