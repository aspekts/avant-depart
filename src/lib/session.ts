import crypto from "node:crypto";

const SESSION_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function isValidSessionId(value: string | null | undefined): value is string {
  return typeof value === "string" && SESSION_RE.test(value);
}

export function generateSessionId(): string {
  return crypto.randomBytes(18).toString("base64url");
}
