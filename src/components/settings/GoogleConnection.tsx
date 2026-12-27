import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import GoogleIcon from '../GoogleIcon';
import FormError from '../auth/FormError';
import { googleErrorMessage, googleStartUrl } from '../../lib/googleErrors';
import { useAuthStore } from '../../store/authStore';

/** Lets a signed-in password user add Google as a second way in. */
export const GoogleConnection = () => {
  const linked = useAuthStore((s) => Boolean(s.user?.googleLinked));
  const [params, setParams] = useSearchParams();
  const code = params.get('google_error');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    setMessage(googleErrorMessage(code));
    const next = new URLSearchParams(params);
    next.delete('google_error');
    setParams(next, { replace: true });
  }, [code, params, setParams]);

  if (linked) {
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-text">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        Google sign-in is connected.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-text-muted">Connect Google to sign in without typing your password.</p>
      <a href={googleStartUrl('link')} className="btn btn-secondary btn-lg w-full gap-2.5 sm:w-auto">
        <GoogleIcon />
        Connect Google
      </a>
      <FormError message={message} />
    </div>
  );
};

export default GoogleConnection;
