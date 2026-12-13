import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { Field, inputClass } from "../components/Field";
import type { User } from "../types";

export default function Login() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const user = await api.post<User>("/api/auth/login", { email, password });
      await refresh();
      navigate(user.onboarding_complete ? "/" : "/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your ledger.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && <p className="neg text-sm">{error}</p>}
        <button className="w-full rounded-full bg-forest py-2.5 text-paper">Sign in</button>
      </form>
      <p className="mt-5 text-sm text-muted">
        New here? <Link to="/signup" className="text-forest">Create an account</Link>
      </p>
    </AuthShell>
  );
}

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="auth-shell flex min-h-dvh flex-col justify-center">
      <p className="font-display text-4xl text-forest">Khata</p>
      <h1 className="mt-6 text-3xl">{title}</h1>
      <p className="mt-1 text-muted">{subtitle}</p>
      <div className="card mt-8 p-6">{children}</div>
    </div>
  );
}
