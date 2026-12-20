/**
 * Account sign-in and sign-up gate (`/signin`).
 *
 * Validates logins and registrations strictly against the localStorage-backed
 * account registry (`audittrace_users`) using Web Crypto SHA-256 hashing.
 * Supports `?mode=login` and `?mode=signup`, plus 1-click demo access.
 */

import { useEffect, useState, type FormEvent } from "react";
import { authenticateUser, isValidEmail, registerUser } from "../lib/auth";
import type { AppRoute, IndustryOption, SignInMode, StoredUserRecord } from "../types/audit";
import { PillButton } from "./ui/primitives";

interface SignInPageProps {
  initialMode: SignInMode;
  onNavigate: (route: AppRoute, query?: string) => void;
  onAuthSuccess: (user: StoredUserRecord) => void;
  onEnterDemo: () => void;
}

const INDUSTRIES: IndustryOption[] = [
  "Fintech",
  "Banking",
  "Audit & Assurance",
  "Startup",
  "Investing",
];

type FieldErrors = Partial<
  Record<
    "firstName" | "lastName" | "company" | "email" | "password" | "confirmPassword",
    string
  >
>;

const labelStyle = {
  display: "block",
  fontSize: 10.5,
  fontWeight: 600,
  letterSpacing: "0.05em",
  color: "var(--text-muted)",
  textTransform: "uppercase" as const,
  marginBottom: 6,
};

const fieldErrorStyle = {
  marginTop: 5,
  fontSize: 11.5,
  color: "var(--red)",
  lineHeight: 1.35,
};

export function SignInPage({
  initialMode,
  onNavigate,
  onAuthSuccess,
  onEnterDemo,
}: SignInPageProps) {
  const [mode, setMode] = useState<SignInMode>(initialMode);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [company, setCompany] = useState("");
  const [industry, setIndustry] = useState<IndustryOption>("Fintech");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setFormError(null);
    setFieldErrors({});
    setShowForgotNote(false);
  }, [initialMode]);

  const switchMode = (next: SignInMode) => {
    setMode(next);
    setFormError(null);
    setFieldErrors({});
    setShowForgotNote(false);
    onNavigate("/signin", next === "signup" ? "mode=signup" : "mode=login");
  };

  const clearFieldError = (key: keyof FieldErrors) => {
    if (!fieldErrors[key]) return;
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setShowForgotNote(false);

    const errors: FieldErrors = {};

    if (mode === "signup") {
      if (!firstName.trim()) errors.firstName = "First name is required.";
      if (!lastName.trim()) errors.lastName = "Last name is required.";
      if (!company.trim()) errors.company = "Company or organization name is required.";
      if (!email.trim()) {
        errors.email = "Email address is required.";
      } else if (!isValidEmail(email)) {
        errors.email = "Please enter a valid email address.";
      }
      if (!password) {
        errors.password = "Password is required.";
      } else if (password.length < 6) {
        errors.password = "Password must be at least 6 characters.";
      }
      if (!confirmPassword) {
        errors.confirmPassword = "Please confirm your password.";
      } else if (password !== confirmPassword) {
        errors.confirmPassword = "Passwords do not match.";
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }

      setFieldErrors({});
      setIsSubmitting(true);
      try {
        const result = await registerUser({
          firstName,
          lastName,
          company,
          industry,
          email,
          password,
        });
        if (!result.ok) {
          setFormError(result.error);
          return;
        }
        onAuthSuccess(result.user);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Login mode
    if (!email.trim()) {
      errors.email = "Email address is required.";
    } else if (!isValidEmail(email)) {
      errors.email = "Please enter a valid email address.";
    }
    if (!password) {
      errors.password = "Password is required.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const result = await authenticateUser(email, password);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      onAuthSuccess(result.user);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-app)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "34px 18px",
      }}
    >
      <div style={{ width: "100%", maxWidth: mode === "signup" ? 440 : 390 }}>
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em", color: "#ffffff" }}>
            AuditTrace
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--text-muted)" }}>
            {mode === "login"
              ? "Sign in to verify your filings"
              : "Create your account to start verifying filings"}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="at-card" style={{ padding: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {formError && (
              <div
                role="alert"
                style={{
                  fontSize: 12.5,
                  lineHeight: 1.45,
                  color: "var(--red)",
                  background: "var(--red-bg)",
                  border: "1px solid var(--red-border)",
                  borderRadius: 9,
                  padding: "10px 12px",
                }}
              >
                {formError}
              </div>
            )}

            {mode === "signup" && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label htmlFor="signup-first" style={labelStyle}>
                      FIRST NAME
                    </label>
                    <input
                      id="signup-first"
                      type="text"
                      className="at-input"
                      placeholder="Priya"
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        clearFieldError("firstName");
                      }}
                    />
                    {fieldErrors.firstName && (
                      <div style={fieldErrorStyle}>{fieldErrors.firstName}</div>
                    )}
                  </div>

                  <div>
                    <label htmlFor="signup-last" style={labelStyle}>
                      LAST NAME
                    </label>
                    <input
                      id="signup-last"
                      type="text"
                      className="at-input"
                      placeholder="Sharma"
                      value={lastName}
                      onChange={(e) => {
                        setLastName(e.target.value);
                        clearFieldError("lastName");
                      }}
                    />
                    {fieldErrors.lastName && (
                      <div style={fieldErrorStyle}>{fieldErrors.lastName}</div>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="signup-company" style={labelStyle}>
                    COMPANY / ORGANIZATION NAME
                  </label>
                  <input
                    id="signup-company"
                    type="text"
                    className="at-input"
                    placeholder="Acme Capital"
                    value={company}
                    onChange={(e) => {
                      setCompany(e.target.value);
                      clearFieldError("company");
                    }}
                  />
                  {fieldErrors.company && <div style={fieldErrorStyle}>{fieldErrors.company}</div>}
                </div>

                <div>
                  <label htmlFor="signup-industry" style={labelStyle}>
                    INDUSTRY
                  </label>
                  <select
                    id="signup-industry"
                    className="at-input"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value as IndustryOption)}
                  >
                    {INDUSTRIES.map((ind) => (
                      <option key={ind} value={ind} style={{ background: "var(--surface-raised)" }}>
                        {ind}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label htmlFor="signin-email" style={labelStyle}>
                EMAIL ADDRESS
              </label>
              <input
                id="signin-email"
                type="email"
                className="at-input"
                placeholder="you@company.com"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError("email");
                  if (formError) setFormError(null);
                }}
              />
              {fieldErrors.email && <div style={fieldErrorStyle}>{fieldErrors.email}</div>}
            </div>

            <div>
              <label htmlFor="signin-password" style={labelStyle}>
                PASSWORD
              </label>
              <input
                id="signin-password"
                type="password"
                className="at-input"
                placeholder={mode === "signup" ? "At least 6 characters" : "••••••••"}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError("password");
                  if (formError) setFormError(null);
                }}
              />
              {fieldErrors.password && <div style={fieldErrorStyle}>{fieldErrors.password}</div>}
            </div>

            {mode === "signup" && (
              <div>
                <label htmlFor="signup-confirm-password" style={labelStyle}>
                  CONFIRM PASSWORD
                </label>
                <input
                  id="signup-confirm-password"
                  type="password"
                  className="at-input"
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    clearFieldError("confirmPassword");
                  }}
                />
                {fieldErrors.confirmPassword && (
                  <div style={fieldErrorStyle}>{fieldErrors.confirmPassword}</div>
                )}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 9, marginTop: 4 }}>
              <PillButton
                type="submit"
                variant="blue"
                disabled={isSubmitting}
                style={{ width: "100%" }}
              >
                {isSubmitting
                  ? mode === "login"
                    ? "Signing in…"
                    : "Creating account…"
                  : mode === "login"
                    ? "Sign in"
                    : "Create account"}
              </PillButton>
              <PillButton
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={onEnterDemo}
                style={{ width: "100%" }}
              >
                Continue with demo account
              </PillButton>
            </div>

            {showForgotNote && (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  background: "var(--surface-raised)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 9,
                  padding: "9px 11px",
                  lineHeight: 1.45,
                }}
              >
                Accounts are stored locally in this browser. Create a new account or click Continue
                with demo account to jump straight in.
              </div>
            )}

            <div style={{ textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
              {mode === "login" ? "New here? " : "Already have an account? "}
              <button
                type="button"
                onClick={() => switchMode(mode === "login" ? "signup" : "login")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--accent-link)",
                  fontSize: 12,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
              {mode === "login" && (
                <>
                  <span> · </span>
                  <button
                    type="button"
                    onClick={() => setShowForgotNote(true)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--accent-link)",
                      fontSize: 12,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    Forgot password?
                  </button>
                </>
              )}
            </div>
          </div>
        </form>

        <div style={{ textAlign: "center", marginTop: 18 }}>
          <button
            type="button"
            onClick={() => onNavigate("/")}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-muted)",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            ← Back to home
          </button>
        </div>
      </div>
    </div>
  );
}
