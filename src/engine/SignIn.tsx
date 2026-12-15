/** The firm's sign-in: email and password against the tenant's user pool, then a new password or an authenticator
 * code when Cognito asks for one. */
import { ArrowRight, Eye, EyeOff, Lock } from "lucide-react";
import { type FormEvent, useState } from "react";

import { type SignInStep, useAuth } from "./auth";
import SignInPage from "./SignInPage";

/** A password field with the eye button that shows what was typed. */
function PasswordField(props: { id: string; label: string; placeholder?: string; autoComplete: string; autoFocus?: boolean; value: string; onChange: (value: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="password">
        <input
          id={props.id}
          type={shown ? "text" : "password"}
          autoComplete={props.autoComplete}
          autoFocus={props.autoFocus}
          placeholder={props.placeholder}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <button type="button" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
        </button>
      </div>
    </div>
  );
}

export default function SignIn() {
  const { authenticator, refresh } = useAuth();
  const [step, setStep] = useState<Exclude<SignInStep, "signed_in">>("new_password_required");
  const [started, setStarted] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const go = async (attempt: () => Promise<SignInStep>) => {
    setBusy(true);
    setProblem("");
    try {
      const next = await attempt();
      if (next === "signed_in") refresh();
      else {
        setStarted(true);
        setStep(next);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The sign-in failed. Try again.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!started) {
      if (!email.trim() || !password) return setProblem("Enter your email and password.");
      void go(() => authenticator.signIn(email.trim(), password));
    } else if (step === "new_password_required") {
      if (!newPassword) return setProblem("Choose a new password.");
      void go(() => authenticator.completeNewPassword(newPassword));
    } else {
      if (!/^\d{6}$/.test(code.trim())) return setProblem("Enter the 6-digit code from your authenticator app.");
      void go(() => authenticator.submitTotp(code.trim()));
    }
  };

  return (
    <SignInPage>
      <p className="sign-in-secure">
        <span>
          <Lock size={11} strokeWidth={2.6} aria-hidden />
        </span>
        Secure sign-in
      </p>
      <h1 className={started ? "long" : undefined}>{!started ? "Sign in" : step === "new_password_required" ? "Choose a new password" : "Enter your code"}</h1>
      <p className="muted">
        {!started
          ? "Use the account your firm set up for you."
          : step === "new_password_required"
            ? "Your account has a temporary password. Pick your own to finish signing in."
            : "Open your authenticator app and enter the 6-digit code."}
      </p>
      <form onSubmit={submit} noValidate>
        {!started ? (
          <>
            <div className="field">
              <label htmlFor="si-email">Work email</label>
              <input id="si-email" type="email" autoComplete="username" autoFocus placeholder="you@yourfirm.com" value={email} onChange={(e) => setEmail(e.target.value.replace(/\s/g, ""))} />
            </div>
            <PasswordField key="si-password" id="si-password" label="Password" placeholder="Enter your password" autoComplete="current-password" value={password} onChange={setPassword} />
          </>
        ) : step === "new_password_required" ? (
          <PasswordField key="si-new" id="si-new" label="New password" autoComplete="new-password" autoFocus value={newPassword} onChange={setNewPassword} />
        ) : (
          <div className="field">
            <label htmlFor="si-code">Code</label>
            <input id="si-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </div>
        )}
        {problem && (
          <p className="alert red" role="alert">
            {problem}
          </p>
        )}
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Signing in…" : !started ? "Sign in" : "Continue"} {!busy && <ArrowRight size={17} aria-hidden />}
        </button>
      </form>
      <p className="fine">Need access? Contact your firm administrator.</p>
    </SignInPage>
  );
}
