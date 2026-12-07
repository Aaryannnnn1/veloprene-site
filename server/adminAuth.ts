import type { NextFunction, Request, Response } from "express";
import { parse as parseCookies } from "cookie";
import { SignJWT, jwtVerify } from "jose";
import { ENV } from "./_core/env";
import { getSessionCookieOptions } from "./_core/cookies";

/**
 * Admin session authentication.
 * Separate from the Manus OAuth flow used for normal end users — this is
 * a simple username/password gate for the ASN BetaNuc staff dashboard.
 *
 * Credentials come from env:
 *   ADMIN_USER  (default "Nitin")
 *   ADMIN_PASS  (default "Aaryan")
 *
 * The JWT is signed with the same cookieSecret / JWT_SECRET the rest of
 * the app uses. Token lives in an httpOnly cookie — the raw value never
 * reaches JavaScript on the client, so XSS can't exfiltrate it.
 */

export const ADMIN_COOKIE_NAME = "asn_admin_session";
const ADMIN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getSecretKey(): Uint8Array {
  const secret = ENV.cookieSecret || "asn-admin-dev-secret";
  // jose wants a Uint8Array; TextEncoder is safe in Node.
  return new TextEncoder().encode(secret);
}

function getCredentials(): { user: string; pass: string } {
  return {
    user: process.env.ADMIN_USER?.trim() || "Nitin",
    pass: process.env.ADMIN_PASS?.trim() || "Aaryan",
  };
}

export async function signAdminToken(): Promise<string> {
  const now = Date.now();
  const exp = Math.floor((now + ADMIN_TTL_MS) / 1000);
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(exp)
    .sign(getSecretKey());
}

export async function verifyAdminToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    return payload?.role === "admin";
  } catch {
    return false;
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  const parsed = parseCookies(header);
  return parsed[name];
}

export async function isAdminRequest(req: Request): Promise<boolean> {
  const token = readCookie(req, ADMIN_COOKIE_NAME);
  return verifyAdminToken(token);
}

/**
 * Express middleware to lock a route to authenticated admins.
 * Responds with 401 for anyone without a valid session cookie.
 */
export function requireAdmin() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const ok = await isAdminRequest(req);
    if (!ok) {
      res.status(401).json({ error: "Admin authentication required" });
      return;
    }
    next();
  };
}

function cookieOptsFor(req: Request) {
  const baseOpts = getSessionCookieOptions(req);
  // Browsers silently drop SameSite=None cookies when Secure is false
  // (i.e. plain HTTP localhost dev). Fall back to 'lax' so the dev login
  // actually sticks. In production (HTTPS) this stays 'none'.
  const sameSite: "lax" | "none" = baseOpts.secure ? "none" : "lax";
  return { ...baseOpts, sameSite };
}

export async function setAdminCookie(req: Request, res: Response): Promise<void> {
  const token = await signAdminToken();
  // Express's res.cookie expects maxAge in milliseconds.
  res.cookie(ADMIN_COOKIE_NAME, token, {
    ...cookieOptsFor(req),
    maxAge: ADMIN_TTL_MS,
  });
}

export function clearAdminCookie(req: Request, res: Response): void {
  res.clearCookie(ADMIN_COOKIE_NAME, {
    ...cookieOptsFor(req),
    maxAge: -1,
  });
}

export async function attemptAdminLogin(
  req: Request,
  res: Response,
  body: unknown
): Promise<{ ok: boolean; error?: string; status?: number }> {
  if (!body || typeof body !== "object") {
    return { ok: false, status: 400, error: "Invalid request body" };
  }
  const { username, password } = body as { username?: unknown; password?: unknown };
  if (typeof username !== "string" || typeof password !== "string") {
    return { ok: false, status: 400, error: "Username and password are required" };
  }

  const expected = getCredentials();

  // Constant-time-ish comparison to discourage timing side channels.
  const uMatch = timingSafeEqualStr(username.trim(), expected.user);
  const pMatch = timingSafeEqualStr(password, expected.pass);

  if (!uMatch || !pMatch) {
    return { ok: false, status: 401, error: "Invalid username or password" };
  }

  await setAdminCookie(req, res);
  return { ok: true };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) {
    // Still do a dummy compare to avoid early return timing leak.
    let dummy = 0;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      dummy |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
    }
    // dummy isn't returned, we only care that we spent ~equivalent time.
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
