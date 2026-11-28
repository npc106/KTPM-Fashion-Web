import { FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  login,
  logout,
  register,
  restoreSession,
} from "./features/auth/auth.api";
import type {
  AuthSession,
  LoginRequest,
  RegisterRequest,
} from "./features/auth/auth.types";
import {
  validateLogin,
  validateRegister,
} from "./features/auth/auth.validation";
import CatalogPage from "./features/catalog/CatalogPage";
import AdminPage from "./features/admin/AdminPage";

const initialLogin: LoginRequest = {
  email: "",
  password: "",
  rememberMe: false,
};

const initialRegister: RegisterRequest = {
  fullName: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
};

type AuthMode = "login" | "register";
type FormErrors = Record<string, string | undefined>;

function App() {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<AuthMode>("login");
  const [loginValues, setLoginValues] = useState(initialLogin);
  const [registerValues, setRegisterValues] = useState(initialRegister);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<
    { type: "success" | "error"; message: string } | undefined
  >();
  const [showPassword, setShowPassword] = useState(false);
  const [session, setSession] = useState<AuthSession>();
  const [isRestoring, setIsRestoring] = useState(true);
  // Guests browse the shop by default; the auth form is only shown on demand.
  const [showAuthForm, setShowAuthForm] = useState(false);

  useEffect(() => {
    void restoreSession().then((restored) => {
      setSession(restored);
      setIsRestoring(false);
    });
  }, []);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrors({});
    setFeedback(undefined);
    setShowPassword(false);
  }

  function updateLoginField(
    field: keyof LoginRequest,
    value: string | boolean,
  ) {
    setLoginValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFeedback(undefined);
  }

  function updateRegisterField(field: keyof RegisterRequest, value: string) {
    setRegisterValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFeedback(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors =
      mode === "login"
        ? validateLogin(loginValues, t)
        : validateRegister(registerValues, t);
    setErrors({ ...nextErrors });
    setFeedback(undefined);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === "login") {
        const nextSession = await login(loginValues);
        setSession(nextSession);
        setShowAuthForm(false);
        setFeedback({ type: "success", message: t("success") });
      } else {
        await register(registerValues);
        setRegisterValues(initialRegister);
        switchMode("login");
        setFeedback({
          type: "success",
          message: t("registrationSuccess"),
        });
      }
    } catch (error) {
      const code = (error as { code?: string }).code;
      setFeedback({
        type: "error",
        message:
          code === "EMAIL_ALREADY_EXISTS" || code === "ACCOUNT_ALREADY_EXISTS"
            ? t("emailAlreadyExists")
            : code === "NETWORK_ERROR"
              ? t("networkError")
            : t("invalidCredentials"),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function toggleLanguage() {
    const nextLanguage = i18n.language === "vi" ? "en" : "vi";
    void i18n.changeLanguage(nextLanguage);
    localStorage.setItem("language", nextLanguage);
    document.documentElement.lang = nextLanguage;
  }

  if (isRestoring) {
    return <main className="loading-screen">{t("loading")}</main>;
  }

  if (session?.user.role === "ADMIN") {
    return (
      <AdminPage
        user={session.user}
        onLogout={() => {
          logout();
          setSession(undefined);
        }}
      />
    );
  }

  if (session) {
    return (
      <CatalogPage
        key="member"
        user={session.user}
        onUserUpdated={(updatedUser) =>
          setSession((cur) => (cur ? { ...cur, user: updatedUser } : cur))
        }
        onLogout={() => {
          logout();
          setSession(undefined);
        }}
      />
    );
  }

  if (!showAuthForm) {
    return (
      <CatalogPage
        key="guest"
        onRequireLogin={() => {
          setMode("login");
          setErrors({});
          setFeedback(undefined);
          setShowAuthForm(true);
        }}
      />
    );
  }

  const isRegistering = mode === "register";
  const passwordErrorId = isRegistering
    ? "register-password-error"
    : "password-error";

  return (
    <main className="auth-shell">
      <section className="brand-panel" aria-label={t("brand")}>
        <div className="brand-mark">FH</div>
        <div className="brand-copy">
          <p className="brand-name">{t("brand")}</p>
          <p className="brand-tagline">{t("tagline")}</p>
        </div>
        <div className="brand-note">
          <span>“</span>
          <p>{t("brandNote")}</p>
        </div>
      </section>

      <section className="form-panel">
        <button
          className="language-toggle"
          type="button"
          onClick={toggleLanguage}
        >
          <span aria-hidden="true">◎</span>
          {i18n.language === "vi" ? "EN" : "VI"}
          <span className="sr-only">{t("language")}</span>
        </button>

        <div className="form-content">
          <button
            className="text-button"
            type="button"
            onClick={() => setShowAuthForm(false)}
          >
            {t("backToShop")}
          </button>
          <p className="eyebrow">{t("eyebrow")}</p>
          <h1>{isRegistering ? t("registerTitle") : t("title")}</h1>
          <p className="subtitle">
            {isRegistering ? t("registerSubtitle") : t("subtitle")}
          </p>

          <form onSubmit={handleSubmit} noValidate>
            {isRegistering && (
              <div className="field">
                <label htmlFor="fullName">{t("name")}</label>
                <input
                  id="fullName"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  placeholder={t("namePlaceholder")}
                  value={registerValues.fullName}
                  onChange={(event) =>
                    updateRegisterField("fullName", event.target.value)
                  }
                  aria-invalid={Boolean(errors.fullName)}
                />
                {errors.fullName && <p className="field-error">{errors.fullName}</p>}
              </div>
            )}

            <div className="field">
              <label htmlFor="email">{t("email")}</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder={t("emailPlaceholder")}
                value={isRegistering ? registerValues.email : loginValues.email}
                onChange={(event) =>
                  isRegistering
                    ? updateRegisterField("email", event.target.value)
                    : updateLoginField("email", event.target.value)
                }
                aria-invalid={Boolean(errors.email)}
              />
              {errors.email && <p className="field-error">{errors.email}</p>}
            </div>

            {isRegistering && (
              <div className="field">
                <label htmlFor="phone">{t("phone")}</label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  placeholder={t("phonePlaceholder")}
                  value={registerValues.phone}
                  onChange={(event) =>
                    updateRegisterField("phone", event.target.value)
                  }
                  aria-invalid={Boolean(errors.phone)}
                />
                {errors.phone && <p className="field-error">{errors.phone}</p>}
              </div>
            )}

            <div className="field">
              <div className="label-row">
                <label htmlFor="password">{t("password")}</label>
                {!isRegistering && (
                  <button className="text-button" type="button">
                    {t("forgot")}
                  </button>
                )}
              </div>
              <div className="password-input">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    isRegistering ? "new-password" : "current-password"
                  }
                  placeholder={t("passwordPlaceholder")}
                  value={
                    isRegistering
                      ? registerValues.password
                      : loginValues.password
                  }
                  onChange={(event) =>
                    isRegistering
                      ? updateRegisterField("password", event.target.value)
                      : updateLoginField("password", event.target.value)
                  }
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? passwordErrorId : undefined
                  }
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={
                    showPassword ? t("hidePassword") : t("showPassword")
                  }
                >
                  {showPassword ? "◉" : "◌"}
                </button>
              </div>
              {errors.password && (
                <p className="field-error" id={passwordErrorId}>
                  {errors.password}
                </p>
              )}
            </div>

            {isRegistering && (
              <div className="field">
                <label htmlFor="confirmPassword">{t("confirmPassword")}</label>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder={t("confirmPasswordPlaceholder")}
                  value={registerValues.confirmPassword}
                  onChange={(event) =>
                    updateRegisterField("confirmPassword", event.target.value)
                  }
                  aria-invalid={Boolean(errors.confirmPassword)}
                />
                {errors.confirmPassword && (
                  <p className="field-error">{errors.confirmPassword}</p>
                )}
              </div>
            )}

            {!isRegistering && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={loginValues.rememberMe}
                  onChange={(event) =>
                    updateLoginField("rememberMe", event.target.checked)
                  }
                />
                <span>{t("remember")}</span>
              </label>
            )}

            {feedback && (
              <p className={`feedback ${feedback.type}`} role="status">
                {feedback.message}
              </p>
            )}

            <button
              className="submit-button"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? isRegistering
                  ? t("registerLoading")
                  : t("loading")
                : isRegistering
                  ? t("registerSubmit")
                  : t("submit")}
              {!isSubmitting && <span aria-hidden="true">→</span>}
            </button>
          </form>

          <p className="register-prompt">
            {isRegistering ? t("hasAccount") : t("noAccount")}{" "}
            <button
              className="text-button register-button"
              type="button"
              onClick={() => switchMode(isRegistering ? "login" : "register")}
            >
              {isRegistering ? t("login") : t("register")}
            </button>
          </p>

          {!isRegistering && (
            <aside className="demo-note">
              <strong>{t("demoTitle")}</strong>
              <span>{t("demoText")}</span>
            </aside>
          )}
        </div>
      </section>
    </main>
  );
}

export default App;
