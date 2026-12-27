/** Where to send someone after they sign in: the page they asked for, if it is inside the app. */
const KEY = 'notes-return-to';

/** Only app paths: never another site, and never the auth pages themselves. */
export const safeReturnPath = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  // The URL parser drops tabs and line breaks, which would turn `/\t/host` into another site.
  if (/\p{Cc}/u.test(value)) return null;
  return /^\/(login|register|auth)(\/|\?|$)/.test(value) ? null : value;
};

export const rememberReturnPath = (path: string | null): void => {
  try {
    if (path) sessionStorage.setItem(KEY, path);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the user lands on the notes list instead */
  }
};

export const takeReturnPath = (): string | null => {
  try {
    const value = safeReturnPath(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
};
