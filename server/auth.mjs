import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_BYTES = 32;
const MAX_PASSWORD_CHARS = 1024;
const SESSION_COOKIE = "compac_session";

function digest(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const key = part.slice(0, i).trim();
    const raw = part.slice(i + 1).trim();
    try { out[key] = decodeURIComponent(raw); } catch { out[key] = raw; }
  }
  return out;
}

export function createPasswordVerifier(password) {
  if (typeof password !== "string" || !password.length || password.length > MAX_PASSWORD_CHARS) throw new Error("Authentication password must be between 1 and 1024 characters.");
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_BYTES, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password, verifier) {
  if (typeof password !== "string" || !password.length || password.length > MAX_PASSWORD_CHARS || !verifier) return false;
  try {
    const [scheme, n, r, p, saltText, hashText] = String(verifier).split("$");
    if (scheme !== "scrypt" || !saltText || !hashText) return false;
    const N = Number(n), rr = Number(r), pp = Number(p);
    // Accept only the documented scrypt parameters to avoid hostile/expensive verifier input.
    if (N !== SCRYPT.N || rr !== SCRYPT.r || pp !== SCRYPT.p) return false;
    const salt = Buffer.from(saltText, "base64");
    const expected = Buffer.from(hashText, "base64");
    if (salt.length < 8 || expected.length !== KEY_BYTES) return false;
    const actual = scryptSync(password, salt, expected.length, SCRYPT);
    return timingSafeEqual(actual, expected);
  } catch { return false; }
}

/**
 * In-memory password gate for CompacTela. Only a scrypt verifier/password is
 * retained in the backend and inherited environment is cleaned by index.mjs.
 * Sessions are opaque random tokens; only their SHA-256 digests live in memory.
 */
export class AuthGate {
  constructor({ verifier = "", password = "", ttlMs = 12 * 60 * 60 * 1000, maxAttempts = 5, windowMs = 15 * 60 * 1000, iframeCookies = false } = {}) {
    this.enabled = false;
    this.verifier = "";
    if (verifier) { this.verifier = String(verifier); this.enabled = true; }
    else if (password) { this.verifier = createPasswordVerifier(String(password)); this.enabled = true; }
    this.ttlMs = ttlMs;
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    // Colab's managed port proxy renders the studio in a nested HTTPS iframe.
    // CHIPS cookies stay partitioned to that Colab top-level site while being
    // available to fetch/EventSource requests made inside the iframe.
    this.iframeCookies = Boolean(iframeCookies);
    this.sessions = new Map();
    this.failures = new Map();
  }

  cleanup(now = Date.now()) {
    for (const [key, session] of this.sessions) if (session.expiresAt <= now) this.sessions.delete(key);
    for (const [key, entry] of this.failures) if (entry.resetAt <= now) this.failures.delete(key);
  }

  verify(password, verifier = this.verifier) {
    return this.enabled && verifyPassword(password, verifier);
  }

  issueSession() {
    this.cleanup();
    const token = randomBytes(32).toString("base64url");
    this.sessions.set(digest(token), { expiresAt: Date.now() + this.ttlMs, createdAt: Date.now() });
    return token;
  }

  tokenFrom(req) { return parseCookies(req.headers.cookie)[SESSION_COOKIE] || ""; }

  authenticated(req) {
    if (!this.enabled) return true;
    const token = this.tokenFrom(req);
    if (!token) return false;
    const key = digest(token);
    const session = this.sessions.get(key);
    if (!session) return false;
    if (session.expiresAt <= Date.now()) { this.sessions.delete(key); return false; }
    return true;
  }

  revoke(req) {
    const token = this.tokenFrom(req);
    if (token) this.sessions.delete(digest(token));
  }

  /** Returns remaining lockout seconds, or 0 when an attempt is allowed. */
  retryAfter(key, now = Date.now()) {
    const entry = this.failures.get(key);
    if (!entry) return 0;
    if (entry.resetAt <= now) { this.failures.delete(key); return 0; }
    return entry.count >= this.maxAttempts ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0;
  }

  recordFailure(key, now = Date.now()) {
    let entry = this.failures.get(key);
    if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + this.windowMs };
    entry.count += 1;
    this.failures.set(key, entry);
    // Bound memory if an exposed endpoint is sprayed from many addresses.
    if (this.failures.size > 4096) {
      for (const [k, v] of this.failures) { if (v.resetAt <= now || this.failures.size > 4096) this.failures.delete(k); }
    }
  }

  clearFailures(key) { this.failures.delete(key); }

  cookie(req, token, maxAgeSeconds = Math.floor(this.ttlMs / 1000)) {
    const https = req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
    if (this.iframeCookies) {
      return [
        `${SESSION_COOKIE}=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=None",
        "Secure", "Partitioned", `Max-Age=${Math.max(0, maxAgeSeconds)}`
      ].join("; ");
    }
    return [
      `${SESSION_COOKIE}=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=Strict",
      `Max-Age=${Math.max(0, maxAgeSeconds)}`, ...(https ? ["Secure"] : [])
    ].join("; ");
  }
}
