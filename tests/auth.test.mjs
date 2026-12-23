import test from "node:test";
import assert from "node:assert/strict";
import { AuthGate, createPasswordVerifier, verifyPassword } from "../server/auth.mjs";

test("password verifier is salted scrypt and never stores the plaintext", () => {
  const a = createPasswordVerifier("correct horse battery staple");
  const b = createPasswordVerifier("correct horse battery staple");
  assert.notEqual(a, b);
  assert.match(a, /^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.equal(a.includes("correct horse"), false);
  assert.equal(verifyPassword("correct horse battery staple", a), true);
  assert.equal(verifyPassword("wrong password", a), false);
  assert.equal(verifyPassword("", a), false);
  assert.equal(verifyPassword("anything", "bad-verifier"), false);
  assert.equal(verifyPassword("anything", ""), false);
});

test("AuthGate issues opaque sessions, checks cookies, expires and revokes them", () => {
  const gate = new AuthGate({ password: "s3cret-session-password", ttlMs: 1000 });
  assert.equal(gate.enabled, true);
  assert.equal(gate.verify("s3cret-session-password"), true);
  assert.equal(gate.verify("wrong"), false);
  const token = gate.issueSession();
  assert.ok(token.length >= 40);
  assert.equal([...gate.sessions.keys()].includes(token), false, "only token digest should be stored");
  const req = { headers: { cookie: `other=x; compac_session=${token}` }, secure: false };
  assert.equal(gate.authenticated(req), true);
  assert.equal(gate.authenticated({ headers: { cookie: "compac_session=forged" } }), false);
  assert.equal(gate.authenticated({ headers: {} }), false);
  const header = gate.cookie(req, token);
  assert.match(header, /HttpOnly/); assert.match(header, /SameSite=Strict/); assert.match(header, /Path=\//);
  assert.doesNotMatch(header, /Secure/);
  const secureHeader = gate.cookie({ headers: { "x-forwarded-proto": "https" } }, token);
  assert.match(secureHeader, /Secure/);
  gate.revoke(req);
  assert.equal(gate.authenticated(req), false);
  const expiring = gate.issueSession();
  const session = [...gate.sessions.values()][0];
  session.expiresAt = Date.now() - 1;
  assert.equal(gate.authenticated({ headers: { cookie: `compac_session=${expiring}` } }), false);
});

test("AuthGate rate limiter locks a key after repeated failures and clears on success", () => {
  const gate = new AuthGate({ password: "another-strong-password", maxAttempts: 3, windowMs: 60000 });
  const key = "203.0.113.7";
  assert.equal(gate.retryAfter(key), 0);
  gate.recordFailure(key); gate.recordFailure(key);
  assert.equal(gate.retryAfter(key), 0);
  assert.equal(verifyPassword("wrong", gate.verifier), false);
  gate.recordFailure(key);
  const retry = gate.retryAfter(key);
  assert.ok(retry >= 1 && retry <= 60);
  gate.clearFailures(key);
  assert.equal(gate.retryAfter(key), 0);
  gate.recordFailure(key); gate.recordFailure(key); gate.recordFailure(key);
  assert.ok(gate.retryAfter(key) >= 1);
  gate.failures.get(key).resetAt = Date.now() - 1;
  assert.equal(gate.retryAfter(key), 0);
});

test("disabled AuthGate leaves local unconfigured behavior open", () => {
  const gate = new AuthGate();
  assert.equal(gate.enabled, false);
  assert.equal(gate.authenticated({ headers: {} }), true);
});

test("Colab iframe mode issues partitioned HTTPS-compatible session cookies", () => {
  const gate = new AuthGate({ password: "iframe-session-password", iframeCookies: true });
  const token = gate.issueSession();
  const header = gate.cookie({ headers: {} }, token);
  assert.match(header, /^compac_session=/);
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=None/);
  assert.match(header, /Secure/);
  assert.match(header, /Partitioned/);
  assert.match(header, /Path=\//);
  // Clearing on logout keeps the same partitioning attributes.
  const cleared = gate.cookie({ headers: {} }, "", 0);
  assert.match(cleared, /Max-Age=0/); assert.match(cleared, /Partitioned/); assert.match(cleared, /Secure/);
  assert.equal(gate.authenticated({ headers: { cookie: `compac_session=${token}` } }), true);
});
