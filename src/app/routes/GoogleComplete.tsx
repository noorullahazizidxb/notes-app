import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { authApi } from '../../lib/notesApi';
import { takeReturnPath } from '../../lib/returnTo';
import { useAuthStore } from '../../store/authStore';
import Spinner from '../../components/Spinner';
import Seo from '../../seo/Seo';

/** Landing page after the Google callback. The session cookie is already set; this loads who it belongs to. */
const GoogleComplete = () => {
  const navigate = useNavigate();
  const linking = useSearchParams()[0].get('intent') === 'link';
  const setAuth = useAuthStore((s) => s.setAuth);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    authApi
      .me()
      .then((user) => {
        setAuth(user);
        if (linking) {
          toast.success('Google sign-in connected.');
          navigate('/settings', { replace: true });
        } else {
          toast.success(`Welcome, ${user.name ?? user.email}!`);
          navigate(takeReturnPath() ?? '/notes', { replace: true });
        }
      })
      .catch(() => navigate('/login?error=google_state_mismatch', { replace: true }));
  }, [linking, navigate, setAuth]);

  return (
    <>
      <Seo title="Signing in — DevMinds Notes" noindex />
      <Spinner />
    </>
  );
};

export default GoogleComplete;
