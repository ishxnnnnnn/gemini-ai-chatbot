/** Conservative security headers for a JSON API. */
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  res.removeHeader('X-Powered-By');
  next();
}

/**
 * Simple fixed-window, per-IP rate limiter (in memory).
 * Good for a single instance; use a shared store if you run several.
 */
export function createRateLimiter({ windowMs = 60_000, max = 20, now = () => Date.now(), message } = {}) {
  const hits = new Map();
  let lastSweep = now();

  function limiter(req, res, next) {
    const current = now();
    if (current - lastSweep > windowMs) {
      for (const [key, entry] of hits) {
        if (entry.resetAt <= current) hits.delete(key);
      }
      lastSweep = current;
    }

    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= current) {
      entry = { count: 0, resetAt: current + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    const resetSeconds = Math.ceil((entry.resetAt - current) / 1000);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return res.status(429).json({
        error: message || `Too many requests. Please wait ${resetSeconds}s and try again.`,
      });
    }
    return next();
  }

  limiter.reset = () => hits.clear();
  limiter.size = () => hits.size;
  return limiter;
}

/**
 * CORS options from a comma-separated CORS_ORIGINS env value.
 * Empty means allow any origin (handy for local dev).
 */
export function corsOptionsFrom(originsValue) {
  const allowed = (originsValue || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  if (allowed.length === 0) return { origin: true };
  return {
    origin(origin, cb) {
      // Allow same-origin / non-browser requests (no Origin header).
      if (!origin || allowed.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
  };
}
