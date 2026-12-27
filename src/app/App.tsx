import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { resolveTheme, useNotesStore } from '../store/notesStore';
import { useAuthStore } from '../store/authStore';
import { router } from './root';
import MotionProvider from '../lib/motion/MotionProvider';
import { restoreSession } from '../lib/session';

function App() {
  const theme = useNotesStore((s) => s.theme);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    const applyTheme = () => {
      const resolved = resolveTheme(theme);
      document.documentElement.classList.toggle('dark', resolved === 'dark');
      document.documentElement.dataset.theme = resolved;
      document.documentElement.dataset.themeMode = theme;
    };

    applyTheme();

    if (theme === 'system' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme();
      mql.addEventListener('change', listener);
      return () => mql.removeEventListener('change', listener);
    }
  }, [theme]);

  useEffect(() => {
    void restoreSession();
  }, []);

  useEffect(() => {
    if (userId) void useNotesStore.getState().openWorkspace(userId);
  }, [userId]);

  useEffect(() => {
    // Send queued changes as soon as the connection is back.
    const reconnect = () => void useNotesStore.getState().loadNotes();
    // Keep tabs in step, so one tab cannot overwrite another's queued changes or stay signed in.
    const adopt = (event: StorageEvent) => {
      if (event.key === 'notes-storage') void useNotesStore.getState().adoptOtherTab();
      if (event.key === 'auth-storage') void useAuthStore.persist.rehydrate();
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('storage', adopt);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('storage', adopt);
    };
  }, []);

  return (
    <div className="transition-theme min-h-screen bg-bg text-text">
      <MotionProvider>
        <RouterProvider router={router} />
      </MotionProvider>
    </div>
  );
}

export default App;
