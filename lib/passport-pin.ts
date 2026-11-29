/**
 * PIN access for the private sections of the Employee Safety Passport.
 *
 * Why a PIN and not an OTP:
 *
 * The private cards (Feedback & Suggestion, Grievance & Speak Up, Consequence Record) and the
 * salary slip must not be readable by a colleague or a supervisor who merely knows the
 * employee's ID. An OTP proves control of a phone number but costs an SMS per opening, needs a
 * DLT-registered sender in India, and fails when the worker changes their SIM.
 *
 * A PIN the worker chooses is a *secret*, unlike a date of birth which colleagues celebrate
 * every year and HR forms print. It costs nothing per opening and works offline.
 *
 * What this module deliberately does NOT do: store or compare the PIN in clear text. It derives
 * a salted hash with WebCrypto (PBKDF2-SHA-256) and compares only hashes. A PIN in localStorage
 * in clear would be readable by anyone holding the phone.
 *
 * SECURITY, stated plainly: a hash on the device still only gates *this device*. It is not
 * server authorisation. When the data layer returns, the server must hold its own PIN verifier
 * and issue a short-lived token; this module then becomes the offline cache, not the authority.
 * Until then the demo data behind the PIN is sample data, so the risk is limited to the demo.
 */

/** 4–6 digits. A 4-digit PIN is 10,000 guesses; the attempt limiter below is what makes it safe. */
const PIN_PATTERN = /^\d{4,6}$/;
const MIN_PIN_LENGTH = 4;
const MAX_PIN_LENGTH = 6;
/** Wrong tries before the PIN is locked out. Deliberately small. */
export const MAX_PIN_ATTEMPTS = 5;
/** How long a lockout lasts, in milliseconds. Long enough to make guessing pointless by hand. */
export const PIN_LOCKOUT_MS = 15 * 60 * 1000;
/** PBKDF2 rounds. High enough to make an offline dictionary attack on 10,000 PINs slow. */
const PBKDF2_ROUNDS = 120_000;

export type StoredPin = {
  version: number;
  /** Random per-employee salt, base64. */
  salt: string;
  /** PBKDF2-SHA-256 digest, base64. */
  hash: string;
  /** ISO timestamp the PIN was set, so support can ask "when did you last change it". */
  setAt: string;
};

export type PinAttemptState = {
  failed: number;
  /** ISO timestamp of the moment the lockout ends; absent when not locked. */
  lockedUntil?: string;
};

export const PIN_VERSION = 1;

export function isValidPinFormat(value: string): boolean {
  return PIN_PATTERN.test(value);
}

/** Why a PIN was rejected, so the form can say something useful instead of "invalid". */
export function pinFormatError(value: string): string | null {
  if (!value) return 'Enter a PIN.';
  if (!/^\d+$/.test(value)) return 'Use digits only.';
  if (value.length < MIN_PIN_LENGTH) return `Use at least ${MIN_PIN_LENGTH} digits.`;
  if (value.length > MAX_PIN_LENGTH) return `Use at most ${MAX_PIN_LENGTH} digits.`;
  return null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function randomSalt(): Uint8Array<ArrayBuffer> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  return salt;
}

/**
 * Derive the verifier for a PIN. WebCrypto is unavailable on insecure origins, so this
 * returns null rather than silently storing something weaker.
 */
export async function derivePinHash(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ROUNDS, hash: 'SHA-256' },
    material,
    256
  );
  return toBase64(new Uint8Array(bits));
}

/** Build the record to persist. Returns null when the PIN is malformed or hashing is unavailable. */
export async function createStoredPin(pin: string): Promise<StoredPin | null> {
  if (!isValidPinFormat(pin)) return null;
  const salt = randomSalt();
  const hash = await derivePinHash(pin, salt);
  if (!hash) return null;
  return { version: PIN_VERSION, salt: toBase64(salt), hash, setAt: new Date().toISOString() };
}

/** Constant-time comparison, so a wrong PIN cannot be found by timing the response. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

/**
 * Check a PIN against the stored verifier. Async because hashing is async; the caller should
 * show a busy state rather than freezing the dialog.
 */
export async function verifyPin(pin: string, stored: StoredPin | null): Promise<boolean> {
  if (!stored || stored.version !== PIN_VERSION) return false;
  if (!isValidPinFormat(pin)) return false;
  let salt: Uint8Array<ArrayBuffer>;
  try { salt = fromBase64(stored.salt); } catch { return false; }
  const hash = await derivePinHash(pin, salt);
  if (!hash) return false;
  return timingSafeEqual(hash, stored.hash);
}

/** True while a lockout from repeated wrong PINs is still running. */
export function isLockedOut(state: PinAttemptState | null, now: number = Date.now()): boolean {
  if (!state?.lockedUntil) return false;
  const until = new Date(state.lockedUntil).getTime();
  return Number.isFinite(until) && until > now;
}

/** Remaining lockout time in whole minutes, for the message ("try again in 12 minutes"). */
export function lockoutMinutesLeft(state: PinAttemptState | null, now: number = Date.now()): number {
  if (!state?.lockedUntil) return 0;
  const until = new Date(state.lockedUntil).getTime();
  if (!Number.isFinite(until) || until <= now) return 0;
  return Math.ceil((until - now) / 60_000);
}

/**
 * Apply one failed attempt. Returns the next state: attempts are counted, and the counter
 * turns into a timed lockout at MAX_PIN_ATTEMPTS so a 4-digit PIN cannot be brute-forced by
 * hand or by a loop in the console.
 */
export function registerFailedAttempt(state: PinAttemptState | null, now: number = Date.now()): PinAttemptState {
  const failed = (state?.failed ?? 0) + 1;
  if (failed >= MAX_PIN_ATTEMPTS) {
    return { failed: 0, lockedUntil: new Date(now + PIN_LOCKOUT_MS).toISOString() };
  }
  return { failed, lockedUntil: state?.lockedUntil };
}

/** A correct PIN clears the counter entirely. */
export const CLEARED_ATTEMPTS: PinAttemptState = { failed: 0 };

/* ---------------------------------------------------------------------------------------
 * Persistence
 *
 * Scoped per tenant *and* per employee number: a PIN set by one worker must never unlock
 * another, and must never carry across tenants on a shared phone.
 * ------------------------------------------------------------------------------------- */

export function pinStorageKey(tenantId: string, employeeNo: string): string {
  return `safex-passport-pin:${encodeURIComponent(tenantId)}:${encodeURIComponent(employeeNo.toUpperCase())}`;
}

export function attemptsStorageKey(tenantId: string, employeeNo: string): string {
  return `safex-passport-pin-tries:${encodeURIComponent(tenantId)}:${encodeURIComponent(employeeNo.toUpperCase())}`;
}

function store(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

export function readStoredPin(tenantId: string, employeeNo: string): StoredPin | null {
  const storage = store();
  if (!storage) return null;
  try {
    const raw = storage.getItem(pinStorageKey(tenantId, employeeNo));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPin;
    if (parsed?.version !== PIN_VERSION || !parsed.salt || !parsed.hash) return null;
    return parsed;
  } catch { return null; }
}

export function saveStoredPin(tenantId: string, employeeNo: string, pin: StoredPin): boolean {
  const storage = store();
  if (!storage) return false;
  try { storage.setItem(pinStorageKey(tenantId, employeeNo), JSON.stringify(pin)); return true; }
  catch { return false; }
}

export function clearStoredPin(tenantId: string, employeeNo: string): void {
  const storage = store();
  if (!storage) return;
  try { storage.removeItem(pinStorageKey(tenantId, employeeNo)); } catch { /* nothing to clear */ }
}

export function readAttempts(tenantId: string, employeeNo: string): PinAttemptState | null {
  const storage = store();
  if (!storage) return null;
  try {
    const raw = storage.getItem(attemptsStorageKey(tenantId, employeeNo));
    return raw ? (JSON.parse(raw) as PinAttemptState) : null;
  } catch { return null; }
}

export function saveAttempts(tenantId: string, employeeNo: string, state: PinAttemptState): void {
  const storage = store();
  if (!storage) return;
  try { storage.setItem(attemptsStorageKey(tenantId, employeeNo), JSON.stringify(state)); }
  catch { /* lockout is best-effort; the hash still gates the data */ }
}
