import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, useLocation } from 'react-router-dom';
import React, { Suspense, useEffect, useRef } from 'react';
import NoteGridSkeleton from '../components/NoteGridSkeleton';
import Navbar from '../components/Navbar';
import Drawer from '../components/Drawer';
import NotFound from './routes/NotFound';
import Login from './routes/Login';
import Register from './routes/Register';
import GoogleComplete from './routes/GoogleComplete';
import { Toaster, type ToasterProps } from 'react-hot-toast';
import { useAuthStore } from '../store/authStore';
import SiteFooter from '../components/SiteFooter';
import Landing from './routes/Landing';
import Seo from '../seo/Seo';
import RouteTransition from '../components/motion/RouteTransition';
import SignOutDialog from '../components/SignOutDialog';
import { safeReturnPath } from '../lib/returnTo';

const TOAST_OPTIONS: ToasterProps['toastOptions'] = {
  duration: 2800,
  style: {
    border: '1px solid var(--color-border)',
    background: 'var(--color-paper)',
    color: 'var(--color-text)',
    borderRadius: '1rem',
    fontSize: '0.875rem',
    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
  },
};

const Dashboard = React.lazy(() => import('./routes/Dashboard'));
const loadEditor = () => import('./routes/Editor');
const Editor = React.lazy(loadEditor);
const Favorites = React.lazy(() => import('./routes/Favorites'));
const Settings = React.lazy(() => import('./routes/Settings'));

const PAGE_TITLES: Record<string, string> = {
  editor: 'Editor',
  favorites: 'Favorites',
  settings: 'Settings',
};

const ProtectedLayout = () => {
  const signedIn = useAuthStore((s) => Boolean(s.user));
  const location = useLocation();
  const section = location.pathname.split('/')[1];
  // Fetch the editor while online, so "New note" still opens after the connection drops.
  useEffect(() => {
    if (signedIn) void loadEditor().catch(() => undefined);
  }, [signedIn]);
  // Keyboard and screen reader users continue from the new page, not from the link they used.
  const shownSection = useRef(section);
  useEffect(() => {
    if (shownSection.current === section) return;
    shownSection.current = section;
    const main = document.getElementById('main-content');
    if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
  }, [section]);
  // Remember the page, so signing in (or back in after the session ended) returns to it.
  if (!signedIn) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;

  return (
    <>
      <Seo title={`${PAGE_TITLES[section] ?? 'My notes'} — DevMinds Notes`} noindex />
      <div className="flex min-h-screen flex-col">
        <Drawer />
        <Navbar />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 pb-12 pt-6 sm:px-6 sm:pt-8 lg:px-8 focus:outline-none"
        >
          <Suspense fallback={<NoteGridSkeleton />}>
            <RouteTransition>
              <Outlet />
            </RouteTransition>
          </Suspense>
        </main>
        <SiteFooter to="/notes" />
      </div>
      <SignOutDialog />
      <Toaster
        position="bottom-right"
        reverseOrder={false}
        toastOptions={TOAST_OPTIONS}
        containerStyle={{ zIndex: 9999 }}
      />
    </>
  );
};

const GuestLayout = () => {
  const signedIn = useAuthStore((s) => Boolean(s.user));
  const location = useLocation();
  // Signed-in users leave login/register; right after signing in that means the page they asked for.
  if (signedIn) return <Navigate to={safeReturnPath((location.state as { from?: string } | null)?.from) ?? '/notes'} replace />;
  return (
    <>
      <div className="flex min-h-screen flex-col">
        <div className="flex flex-1 flex-col">
          <Outlet />
        </div>
        <SiteFooter to="/" />
      </div>
      <Toaster
        position="bottom-right"
        toastOptions={TOAST_OPTIONS}
      />
    </>
  );
};

const routes = createRoutesFromElements(
  <>
    <Route element={<GuestLayout />}>
      <Route index element={<Landing />} />
      <Route path="login" element={<Login />} />
      <Route path="register" element={<Register />} />
    </Route>
    <Route path="auth/google/complete" element={<GoogleComplete />} />
    <Route element={<ProtectedLayout />}>
      <Route path="notes" element={<Dashboard />} />
      <Route path="editor/:id?" element={<Editor />} />
      <Route path="favorites" element={<Favorites />} />
      <Route path="settings" element={<Settings />} />
    </Route>
    <Route path="*" element={<NotFound />} />
  </>
);

export const router = createBrowserRouter(routes);
