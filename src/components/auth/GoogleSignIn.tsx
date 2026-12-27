import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import GoogleIcon from '../GoogleIcon';
import FormError from './FormError';
import { googleErrorMessage, googleStartUrl } from '../../lib/googleErrors';
import { rememberReturnPath, safeReturnPath } from '../../lib/returnTo';

/**
 * "or continue with Google". A plain link: the server starts the sign-in, Google returns the browser to
 * the API, and the session arrives as an httpOnly cookie. Failures come back as `?error=<code>`.
 */
export const GoogleSignIn = () => {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const code = params.get('error');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    setMessage(googleErrorMessage(code));
    const next = new URLSearchParams(params);
    next.delete('error');
    setParams(next, { replace: true });
  }, [code, params, setParams]);

  const from = safeReturnPath((location.state as { from?: string } | null)?.from);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 text-xs font-medium text-text-muted">
        <span aria-hidden="true" className="h-px flex-1 bg-border" /> or <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </div>
      <a
        href={googleStartUrl()}
        onClick={() => rememberReturnPath(from)}
        className="btn btn-secondary btn-lg w-full gap-2.5 hover:text-text"
      >
        <GoogleIcon />
        Continue with Google
      </a>
      <FormError message={message} />
    </div>
  );
};

export default GoogleSignIn;
