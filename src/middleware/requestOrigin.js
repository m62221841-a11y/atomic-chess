"use strict";

const APP_URL = process.env.APP_URL || "http://localhost:3000";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

let trustedOrigin;

try {
  trustedOrigin = new URL(APP_URL).origin;
} catch {
  throw new Error("APP_URL must be a valid absolute URL.");
}

/**
 * Reject cross-origin state-changing API requests.
 *
 * Browsers send Origin on fetch/form mutations; Referer is used as a
 * fallback. Requiring one of these headers also blocks legacy form posts
 * that omit Origin, rather than silently allowing an unverifiable request.
 */
function requireSameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const source = req.get("origin") || req.get("referer");

  if (!source) {
    return res.status(403).json({
      error: "درخواست مبدأ معتبر ندارد. صفحه را تازه‌سازی و دوباره تلاش کنید."
    });
  }

  let sourceOrigin;

  try {
    sourceOrigin = new URL(source).origin;
  } catch {
    return res.status(403).json({
      error: "مبدأ درخواست معتبر نیست."
    });
  }

  if (sourceOrigin !== trustedOrigin) {
    return res.status(403).json({
      error: "درخواست بین‌مبدأیی مجاز نیست."
    });
  }

  return next();
}

module.exports = {
  requireSameOrigin
};
