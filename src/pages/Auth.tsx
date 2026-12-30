import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError } from "../lib/api";

function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-cocoa text-ivory lg:block">
        <svg aria-hidden viewBox="0 0 600 600" className="absolute -right-24 -top-24 w-[46rem] text-saffron opacity-25" fill="none" stroke="currentColor" strokeWidth=".8">
          <rect x="100" y="100" width="400" height="400" />
          <path d="M233 100V500M367 100V500M100 233H500M100 367H500" />
          <circle cx="300" cy="300" r="280" />
          <circle cx="300" cy="300" r="200" strokeDasharray="2 6" />
          <rect x="233" y="233" width="134" height="134" fill="currentColor" opacity=".25" stroke="none" />
        </svg>
        <div className="relative flex h-full flex-col justify-between p-12">
          <p className="font-serif text-3xl">Vaastava</p>
          <div>
            <p className="t-label text-gold">Business CRM</p>
            <p className="mt-4 max-w-md font-serif text-5xl leading-[1.02]">
              Every booking, client and payment — <em className="text-gold">in one place.</em>
            </p>
          </div>
          <p className="text-xs text-ivory/50">Authorised Vaastava administrators and staff only. Access is logged.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <p className="font-serif text-2xl lg:hidden">Vaastava CRM</p>
          <h1 className="mt-6 font-serif text-4xl lg:mt-0">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-ink-soft">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete, invalid }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required className="input pr-10" aria-invalid={invalid} />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-faint hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
      </button>
    </div>
  );
}

export function LoginPage() {
  const { status, login, reason } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  const next = new URLSearchParams(loc.search).get("next") || "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  if (status === "authenticated") return <Navigate to={safeNext} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(safeNext, { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Use your Vaastava account.">
      {reason && !error && (
        <p role="status" className="mb-5 rounded-lg border border-saffron/50 bg-butter px-3 py-2 text-sm">
          {reason}
        </p>
      )}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="field-label">
            Email
          </label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className="input" aria-invalid={!!error} autoFocus />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="field-label">
              Password
            </label>
            <Link to="/forgot-password" className="mb-1.5 text-xs font-semibold text-terracotta-ink hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" invalid={!!error} />
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={busy || !email || !password}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Lock aria-hidden className="size-4" />}
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="mt-8 text-xs leading-relaxed text-ink-faint">Accounts are created by the Vaastava system owner. There is no self sign-up.</p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ message: string }>("/api/admin/auth/password/forgot", { email: email.trim() });
      setDone(r.message);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthLayout title="Reset password" subtitle="We’ll email a one-time link that is valid for 30 minutes.">
      {done ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">{done}</p>
          <p className="text-xs text-ink-faint">No email? Ask the system owner to issue a reset link.</p>
          <Link to="/login" className="btn btn-ghost w-full">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="email" className="field-label">
              Email
            </label>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className="input" autoFocus />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button className="btn btn-primary w-full" disabled={busy || !email}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
          <Link to="/login" className="block text-center text-sm font-semibold text-terracotta-ink hover:underline">
            Back to sign in
          </Link>
        </form>
      )}
    </AuthLayout>
  );
}

/** Handles both invitations (first password) and resets. The token is in the URL fragment, which is never sent to servers. */
export function ResetPasswordPage() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "");
  const [check, setCheck] = useState<{ valid: boolean; purpose?: string; email?: string } | null>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Remove the token from the address bar and history straight away.
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    if (!token) {
      setCheck({ valid: false });
      return;
    }
    api.post<{ valid: boolean; purpose?: string; email?: string }>("/api/admin/auth/password/token", { token }).then(setCheck, () => setCheck({ valid: false }));
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError("The passwords do not match.");
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/admin/auth/password/reset", { token, password: pw });
      setDone(true);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const invite = check?.purpose === "INVITE";
  return (
    <AuthLayout title={invite ? "Set your password" : "Choose a new password"} subtitle={check?.email ? `For ${check.email}` : undefined}>
      {!check ? (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Checking link…
        </p>
      ) : done ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg bg-success-bg px-4 py-3 text-sm text-success">Password saved. Any other signed-in devices were signed out.</p>
          <Link to="/login" className="btn btn-primary w-full">
            Sign in
          </Link>
        </div>
      ) : !check.valid ? (
        <div className="space-y-4">
          <p role="alert" className="rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger">
            This link is invalid, already used or has expired.
          </p>
          <Link to="/forgot-password" className="btn btn-ghost w-full">
            Request a new link
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="pw" className="field-label">
              New password
            </label>
            <PasswordInput id="pw" value={pw} onChange={setPw} autoComplete="new-password" />
            <p className="mt-1 text-xs text-ink-faint">At least 12 characters. A short phrase of unrelated words works well.</p>
          </div>
          <div>
            <label htmlFor="pw2" className="field-label">
              Confirm password
            </label>
            <PasswordInput id="pw2" value={pw2} onChange={setPw2} autoComplete="new-password" />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button className="btn btn-primary w-full" disabled={busy || pw.length < 12}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
