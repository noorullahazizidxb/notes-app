import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogIn } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { NotesApiError, authApi } from '../../lib/notesApi';
import { safeReturnPath } from '../../lib/returnTo';
import { executeRecaptcha, preloadRecaptcha } from '../../lib/recaptcha';
import { useAuthStore } from '../../store/authStore';
import AuthLayout from '../../components/auth/AuthLayout';
import FormError from '../../components/auth/FormError';
import { PasswordField, TextField } from '../../components/auth/FormFields';
import Seo from '../../seo/Seo';
import { pageJsonLd } from '../../seo/site';

const Login = () => {
  const navigate = useNavigate();
  const from = safeReturnPath((useLocation().state as { from?: string } | null)?.from);
  const setAuth = useAuthStore((s) => s.setAuth);
  const sessionExpired = useAuthStore((s) => s.sessionExpired);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<'email' | 'credentials' | null>(null);

  useEffect(() => {
    preloadRecaptcha();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setErrorMessage(null);
    setErrorField(null);
    setIsLoading(true);
    try {
      const recaptchaToken = await executeRecaptcha('login');
      const { user } = await authApi.login(email.trim(), password, recaptchaToken);
      setAuth(user);
      toast.success(`Welcome back, ${user.name ?? user.email}!`);
      navigate(from ?? '/notes', { replace: true });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Login failed.');
      if (error instanceof NotesApiError && error.field === 'email') setErrorField('email');
      else setErrorField('credentials');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your notes workspace"
      switchPrompt="No account yet?"
      switchLabel="Create one"
      switchTo="/register"
    >
      <Seo title="Sign in — DevMinds Notes | Online Notes" description="Sign in to DevMinds Notes, the free note taking app, to open your online notes on any device. Continue with Google or email." path="/login" jsonLd={pageJsonLd('Sign in', '/login')} />
      <form
        onSubmit={(e) => void handleSubmit(e)}
        aria-busy={isLoading}
        className="surface-card rounded-3xl p-6 sm:p-8"
      >
        {sessionExpired && !errorMessage ? (
          <p role="status" className="mb-4 rounded-xl border border-accent-line bg-accent-subtle px-3.5 py-2.5 text-sm text-text">
            Your session expired. Sign in again to sync. Notes that had not synced are still on this device.
          </p>
        ) : null}

        <div className="space-y-4">
          <TextField
            label="Email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            aria-invalid={errorField ? true : undefined}
          />
          <PasswordField
            label="Password"
            name="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            aria-invalid={errorField === 'credentials' ? true : undefined}
          />
        </div>

        <div className="mt-4 empty:hidden">
          <FormError message={errorMessage} />
        </div>

        <button type="submit" disabled={isLoading} className="btn btn-primary btn-lg mt-6 w-full">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogIn className="h-4 w-4" aria-hidden="true" />}
          {isLoading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Login;
