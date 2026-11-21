import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import { verifyGoogleIdToken, signOAuthState, verifyOAuthState, startGoogleOAuth } from "./google-auth.js";

const clientId = "finance-toolkit-test-client.apps.googleusercontent.com";
const nonce = "test-nonce-123";
const env = { GOOGLE_CLIENT_ID: clientId, SESSION_SIGNING_KEY: "test-session-signing-secret-32-characters-long" };
const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
jwk.kid = "test-google-key";
jwk.use = "sig";
const fetcher = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json" } });
function b64(value) { return Buffer.from(JSON.stringify(value)).toString("base64url"); }
async function token(overrides = {}) {
  const header = b64({ alg: "RS256", kid: jwk.kid });
  const claims = b64({ iss: "https://accounts.google.com", aud: clientId, sub: "subject-1", email: "analyst@example.com", email_verified: true, nonce, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+300, ...overrides });
  const signed = header + "." + claims;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signed));
  return signed + "." + Buffer.from(signature).toString("base64url");
}

test("valid Google ID token verifies signature and normalized email", async () => {
  const jwt = await token();
  const identity = await verifyGoogleIdToken(jwt, env, nonce, fetcher);
  assert.deepEqual(identity, { email: "analyst@example.com", subject: "subject-1", name: "" });
});
test("rejects invalid audience", async () => {
  const jwt = await token({ aud: "wrong-client" });
  await assert.rejects(() => verifyGoogleIdToken(jwt, env, nonce, fetcher), /ID_TOKEN_CLAIMS_INVALID/);
});
test("rejects mismatched nonce", async () => {
  const jwt = await token({ nonce: "attacker-nonce" });
  await assert.rejects(() => verifyGoogleIdToken(jwt, env, nonce, fetcher), /ID_TOKEN_CLAIMS_INVALID/);
});
test("rejects expired ID token", async () => {
  const jwt = await token({ exp: 1 });
  await assert.rejects(() => verifyGoogleIdToken(jwt, env, nonce, fetcher), /ID_TOKEN_EXPIRED_OR_INVALID/);
});
test("rejects unverified email", async () => {
  const jwt = await token({ email_verified: false });
  await assert.rejects(() => verifyGoogleIdToken(jwt, env, nonce, fetcher), /EMAIL_NOT_VERIFIED/);
});
test("rejects signature tampering", async () => {
  const jwt = await token();
  const parts = jwt.split(".");
  parts[1] = b64({ iss: "https://accounts.google.com", aud: clientId, sub: "changed", email: "analyst@example.com", email_verified: true, nonce, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+300 });
  await assert.rejects(() => verifyGoogleIdToken(parts.join("."), env, nonce, fetcher), /ID_TOKEN_SIGNATURE_INVALID/);
});
test("signed OAuth state verifies and is time bounded", async () => {
  const payload = { state: "state-value", nonce, verifier: "pkce-value", createdAt: 1000 };
  const signed = await signOAuthState(payload, env.SESSION_SIGNING_KEY);
  assert.deepEqual(await verifyOAuthState(signed, env.SESSION_SIGNING_KEY, 1100), payload);
  assert.equal(await verifyOAuthState(signed, env.SESSION_SIGNING_KEY, 1701), null);
  assert.equal(await verifyOAuthState(signed, env.SESSION_SIGNING_KEY, 900), null);
});
test("rejects tampered OAuth state signature", async () => {
  const signed = await signOAuthState({ state: "state-value", createdAt: Math.floor(Date.now()/1000) }, env.SESSION_SIGNING_KEY);
  const parts = signed.split(".");
  parts[1] = parts[1].slice(0, -1) + (parts[1].endsWith("A") ? "B" : "A");
  assert.equal(await verifyOAuthState(parts.join("."), env.SESSION_SIGNING_KEY), null);
});
test("OAuth start uses state cookie, nonce, and PKCE challenge", async () => {
  const response = await startGoogleOAuth(new Request("https://finance-api.example/auth/google/start"), { ...env, OAUTH_REDIRECT_URI: "https://finance-api.example/auth/google/callback", APP_ORIGIN: "https://regtechnexusai.com" });
  assert.equal(response.status, 302);
  assert.match(response.headers.get("set-cookie"), /finance_oauth_state=.*Secure.*HttpOnly.*SameSite=Lax/);
  const target = new URL(response.headers.get("location"));
  assert.equal(target.origin, "https://accounts.google.com");
  assert.equal(target.searchParams.get("code_challenge_method"), "S256");
  assert.ok(target.searchParams.get("state"));
  assert.ok(target.searchParams.get("nonce"));
});
