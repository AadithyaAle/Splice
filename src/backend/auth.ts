// P3: chrome.identity OAuth and token refresh.
//
// Chrome caches tokens and handles expiry, so getToken() is cheap to call before
// every request. Every Google API call in src/backend/ goes through googleFetch(),
// which retries once with a fresh token when Google answers 401.

/** Raised when there is no usable token: the user is signed out or declined consent. */
export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

/** Raised for any non-2xx Google API response other than a recoverable 401. */
export class GoogleApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GoogleApiError";
  }
}

/**
 * Returns an OAuth access token for the scopes in manifest.json.
 * interactive = true may open Google's sign-in / consent window, so only pass it
 * from a user action (for example the Sign in button). Background calls pass false.
 */
export async function getToken(interactive = true): Promise<string> {
  let token: string | undefined;
  try {
    const result = await chrome.identity.getAuthToken({ interactive });
    token = result.token;
  } catch (err) {
    throw new AuthError(err instanceof Error ? err.message : String(err));
  }
  if (!token) throw new AuthError(interactive ? "Sign-in was cancelled." : "Not signed in.");
  return token;
}

/** True when a token can be had without showing any UI. */
export async function isSignedIn(): Promise<boolean> {
  try {
    await getToken(false);
    return true;
  } catch {
    return false;
  }
}

/** Drops one bad token from Chrome's cache so the next getToken() fetches a fresh one. */
export async function invalidateToken(token: string): Promise<void> {
  await chrome.identity.removeCachedAuthToken({ token });
}

/** Signs out of Splice: revokes the current token with Google and clears Chrome's cache. */
export async function signOut(): Promise<void> {
  try {
    const token = await getToken(false);
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: "POST",
    });
  } catch {
    // Already signed out or offline: clearing the cache below is enough.
  }
  await chrome.identity.clearAllCachedAuthTokens();
}

/**
 * fetch() for Google APIs with the bearer token attached.
 * On 401 it drops the cached token and retries once with a fresh one.
 * Returns the parsed JSON body (or undefined for an empty body).
 */
export async function googleFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
  interactive = false,
): Promise<T> {
  let token = await getToken(interactive);
  let res = await send(url, init, token);

  if (res.status === 401) {
    await invalidateToken(token);
    token = await getToken(interactive);
    res = await send(url, init, token);
  }

  if (!res.ok) {
    throw new GoogleApiError(res.status, await errorMessage(res));
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function send(url: string, init: RequestInit, token: string): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(url, { ...init, headers });
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body.error?.message) return `${res.status}: ${body.error.message}`;
  } catch {
    // Body was not JSON.
  }
  return `${res.status}: ${res.statusText || "Google API request failed"}`;
}
