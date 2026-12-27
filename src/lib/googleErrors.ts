const ERRORS: Record<string, string> = {
  google_cancelled: 'Google sign-in was cancelled.',
  google_email_unverified: 'Your Google email is not verified, so we could not sign you in.',
  google_account_conflict: 'This email is already linked to a different Google account.',
  google_link_required:
    'An account with this email already uses a password. Sign in with your password, then connect Google in Settings.',
  google_in_use: 'That Google account is already connected to another account.',
  google_state_mismatch: 'Your Google sign-in session expired. Please try again.',
  google_unavailable: 'Google sign-in is not available right now.',
  unauthenticated: 'Your session ended. Sign in again, then connect Google in Settings.',
  rate_limited: 'Too many attempts. Please wait a few minutes and try again.',
};

/** Turns the `?error=` code from the Google callback into a sentence. */
export const googleErrorMessage = (code: string): string =>
  ERRORS[code] ?? 'Google sign-in failed. Please try again.';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

export const googleStartUrl = (intent: 'login' | 'link' = 'login'): string =>
  `${API_BASE_URL}/api/auth/google${intent === 'link' ? '?intent=link' : ''}`;
