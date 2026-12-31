import { useState } from "react";
import { getFriendlyError, logDevError } from "../utils/errors.js";

const YEAR_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgrad",
];

export default function AuthForm({
  initialMode = "login",
  onAuthSuccess,
  onApiUnreachable,
  signupFn,
  loginFn,
  promptMessage = "",
}) {
  const [mode, setMode] = useState(initialMode);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    course: "",
    year: "1st Year",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError("");
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const email = form.email.trim();
    const password = form.password;

    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }

    if (mode === "signup") {
      if (!form.name.trim() || !form.course.trim() || !form.year.trim()) {
        setError("Please fill in your name, course, and year.");
        return;
      }
      if (password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const data =
        mode === "signup"
          ? await signupFn({
              name: form.name.trim(),
              email,
              password,
              course: form.course.trim(),
              year: form.year.trim(),
            })
          : await loginFn({ email, password });

      onAuthSuccess(data.token, data.user, mode);
    } catch (err) {
      logDevError("Authentication", err);
      if (err?.name === "ApiUnreachableError") {
        onApiUnreachable(getFriendlyError(err));
      } else {
        setError(getFriendlyError(err, { isAuthForm: true }));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card auth-card" aria-label="Authentication">
      <div className="auth-header">
        <h1 className="auth-title">
          {mode === "signup" ? "Join CampusNotes" : "Welcome back"}
        </h1>
        <p className="muted">
          {mode === "signup"
            ? "Create your student account to share and browse notes."
            : "Log in to upload notes and question papers."}
        </p>
      </div>

      {promptMessage ? (
        <div className="info-banner" role="status">
          {promptMessage}
        </div>
      ) : null}

      <div className="segmented" role="tablist" aria-label="Auth mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          className={`segmented-btn ${mode === "login" ? "active" : ""}`}
          onClick={() => switchMode("login")}
        >
          Log In
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          className={`segmented-btn ${mode === "signup" ? "active" : ""}`}
          onClick={() => switchMode("signup")}
        >
          Sign Up
        </button>
      </div>

      {error ? (
        <div className="status-banner error compact" role="alert">
          <p className="status-text">{error}</p>
        </div>
      ) : null}

      <form className="form" onSubmit={handleSubmit} noValidate>
        {mode === "signup" ? (
          <div className="field">
            <label htmlFor="auth-name">Full Name</label>
            <input
              id="auth-name"
              name="name"
              type="text"
              placeholder="e.g. Aarav Sharma"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              autoComplete="name"
              required
            />
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            name="email"
            type="email"
            placeholder="student@college.edu"
            value={form.email}
            onChange={(e) => updateField("email", e.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            name="password"
            type="password"
            placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
            value={form.password}
            onChange={(e) => updateField("password", e.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
          />
        </div>

        {mode === "signup" ? (
          <div className="field-row">
            <div className="field">
              <label htmlFor="auth-course">Course</label>
              <input
                id="auth-course"
                name="course"
                type="text"
                list="course-suggestions"
                placeholder="e.g. B.Tech CSE"
                value={form.course}
                onChange={(e) => updateField("course", e.target.value)}
                required
              />
              <datalist id="course-suggestions">
                <option value="B.Tech CSE" />
                <option value="B.Tech ECE" />
                <option value="BCA" />
                <option value="B.Sc IT" />
                <option value="B.Com" />
                <option value="BBA" />
              </datalist>
            </div>

            <div className="field">
              <label htmlFor="auth-year">Year</label>
              <select
                id="auth-year"
                name="year"
                value={form.year}
                onChange={(e) => updateField("year", e.target.value)}
                required
              >
                {YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={submitting}
        >
          {submitting
            ? mode === "signup"
              ? "Creating account..."
              : "Logging in..."
            : mode === "signup"
              ? "Create Account"
              : "Log In"}
        </button>
      </form>
    </section>
  );
}
