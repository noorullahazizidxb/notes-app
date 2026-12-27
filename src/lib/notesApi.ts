import type { Note, NoteCreateInput, NoteUpdateInput } from '../types/note';
import { useAuthStore, type AuthUser } from '../store/authStore';

type NotesListResponse = { notes: Note[] };
type NoteResponse = { note: Note };
type UserResponse = { user: AuthUser };
export type ImportResult = { imported: number; skipped: number; failed: number };

export class NotesApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    /** The server's current copy, sent with a 409 `conflict`. */
    readonly note?: Note,
    /** The form field a 400 is about. */
    readonly field?: string,
  ) {
    super(message);
    this.name = 'NotesApiError';
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

/** A 401 from these means the credentials just typed were wrong, not that a session ended. */
const SIGN_IN_PATHS = ['/api/auth/login', '/api/auth/register'];

/** A request that has not answered by now is treated like a lost connection, so one hang cannot block the queue. */
const TIMEOUT_MS = 20_000;

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const { token, user } = useAuthStore.getState();
  // Another tab can swap the shared cookie, so note requests name the account they are meant for.
  const account = path.startsWith('/api/notes') ? user?.id : undefined;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(account ? { 'X-Notes-User': account } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code: string | undefined;
    let note: Note | undefined;
    let field: string | undefined;
    try {
      const body = (await response.json()) as { error?: string; code?: string; note?: Note; field?: string };
      if (body.error) message = body.error;
      code = body.code;
      note = body.note;
      field = body.field;
    } catch {
      // ignore JSON parse failures on error responses
    }
    if (response.status === 401 && !SIGN_IN_PATHS.includes(path) && !code?.startsWith('google_')) {
      useAuthStore.getState().expireSession();
    }
    // Only if the app still believes it is that account: a fresh sign-in may have overtaken this answer.
    if (code === 'account_changed' && useAuthStore.getState().user?.id === account) {
      useAuthStore.getState().expireSession();
    }
    throw new NotesApiError(message, response.status, code, note, field);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
};

const post = <T>(path: string, body: unknown): Promise<T> =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const notesApi = {
  list: async (): Promise<Note[]> => (await request<NotesListResponse>('/api/notes')).notes,

  create: async (payload: NoteCreateInput): Promise<Note> =>
    (await post<NoteResponse>('/api/notes', payload)).note,

  update: async (id: string, payload: NoteUpdateInput & { baseUpdatedAt?: string }): Promise<Note> =>
    (
      await request<NoteResponse>(`/api/notes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
    ).note,

  delete: async (id: string): Promise<void> => {
    await request<void>(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  import: (notes: unknown[]): Promise<ImportResult> => post<ImportResult>('/api/notes?action=import', { notes }),
};

export const authApi = {
  register: (email: string, password: string, name?: string, recaptchaToken?: string) =>
    post<UserResponse>('/api/auth/register', { email, password, name, recaptchaToken }),

  login: (email: string, password: string, recaptchaToken?: string) =>
    post<UserResponse>('/api/auth/login', { email, password, recaptchaToken }),

  logout: async (): Promise<void> => {
    await post('/api/auth/logout', {});
  },

  me: async (): Promise<AuthUser> => (await request<UserResponse>('/api/auth/me')).user,
};

/** The request never got a usable answer, so it is worth retrying later unchanged. */
export const isNetworkFailure = (error: unknown): boolean => {
  if (error instanceof NotesApiError) return error.status >= 500 || error.status === 429 || error.status === 408;
  // `TypeError` is a failed fetch; `AbortError` and `TimeoutError` are the request timing out.
  return error instanceof TypeError || (error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name));
};
