import { authApi } from './notesApi';
import { useAuthStore } from '../store/authStore';

/**
 * Run once at start-up: finishes a sign-out that happened offline, or refreshes the signed-in user.
 * The refresh also swaps a pre-cookie stored token for the httpOnly cookie.
 */
export const restoreSession = async (): Promise<void> => {
  const { user, logoutPending } = useAuthStore.getState();

  // Arriving back from Google means a new session has just replaced the one that was to be ended.
  if (logoutPending && window.location.pathname.startsWith('/auth/google/complete')) {
    useAuthStore.setState({ logoutPending: false });
  } else if (logoutPending) {
    await authApi
      .logout()
      .then(() => useAuthStore.setState({ logoutPending: false }))
      .catch(() => undefined);
    return;
  }

  if (!user) return;
  await authApi
    .me()
    .then((fresh) => {
      if (useAuthStore.getState().user?.id === fresh.id) useAuthStore.getState().setAuth(fresh);
    })
    // A 401 already ended the session; anything else is retried on the next start.
    .catch(() => undefined);
};
