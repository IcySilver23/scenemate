import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from '../components/Logo';
import { ErrorBanner, Spinner } from '../components/Ui';

export function ResetPasswordPage() {
  const { user, passwordRecovery, updatePassword, notify } = useApp();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const canReset = Boolean(user) || passwordRecovery;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (password.length < 6) { setError('Use a password with at least 6 characters.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    try {
      await updatePassword(password);
      notify('Password updated. You are signed in.', 'success');
      navigate('/', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell relative flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-[-200px] h-[460px] w-[460px] -translate-x-1/2 rounded-full bg-brand/[0.09] blur-[130px]" />
      </div>
      <div className="relative z-10 w-full max-w-[440px]">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="panel p-5 sm:p-6">
          {!canReset ? (
            <>
              <p className="eyebrow mb-2">Password reset</p>
              <h1 className="font-display text-balance text-[2rem] font-medium leading-[1.03] tracking-[-0.03em] text-cream">This reset link is missing or expired.</h1>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">Open the newest reset email on this device, or request a new link from the sign-in page.</p>
              <Link to="/" className="btn btn-primary btn-block mt-5">Back to sign in</Link>
            </>
          ) : (
            <>
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-brand/15 text-brand"><KeyRound size={20} /></span>
              <p className="eyebrow mb-2">Password reset</p>
              <h1 className="font-display text-balance text-[2rem] font-medium leading-[1.03] tracking-[-0.03em] text-cream">Choose a new password.</h1>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">Use at least 6 characters. You stay signed in after saving.</p>
              <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="reset-password" className="field-label">New password</label>
                  <div className="relative">
                    <input
                      id="reset-password"
                      className="field !pr-12"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={6}
                      required
                    />
                    <button type="button" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-faint hover:text-cream" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="reset-password-confirm" className="field-label">Confirm new password</label>
                  <input
                    id="reset-password-confirm"
                    className="field"
                    type={showPassword ? 'text' : 'password'}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                </div>
                {error && <ErrorBanner message={error} />}
                <button type="submit" className="btn btn-primary btn-lg btn-block !mt-4" disabled={busy}>
                  {busy ? <Spinner className="h-4 w-4" /> : <Check size={17} />} Save new password
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
