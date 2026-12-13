import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { Field, inputClass } from "../components/Field";
import { AuthShell } from "./Login";

export default function Signup() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api.post("/api/auth/signup", { name, email, password });
      await refresh();
      navigate("/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    }
  }

  return (
    <AuthShell title="Open a khata" subtitle="Email, password, then your EMIs.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <input className={inputClass} type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && <p className="neg text-sm">{error}</p>}
        <button className="w-full rounded-full bg-forest py-2.5 text-paper">Create account</button>
      </form>
      <p className="mt-5 text-sm text-muted">
        Already have one? <Link to="/login" className="text-forest">Sign in</Link>
      </p>
    </AuthShell>
  );
}
