import type { TFunction } from "i18next";
import type { LoginRequest, RegisterRequest } from "./auth.types";

export interface LoginErrors {
  email?: string;
  password?: string;
}

export interface RegisterErrors {
  fullName?: string;
  email?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
}

export function validateLogin(values: LoginRequest, t: TFunction): LoginErrors {
  const errors: LoginErrors = {};

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = t("invalidEmail");
  }

  if (!values.password) {
    errors.password = t("requiredPassword");
  }

  return errors;
}

export function validateRegister(
  values: RegisterRequest,
  t: TFunction,
): RegisterErrors {
  const errors: RegisterErrors = {};

  if (!values.fullName.trim() || values.fullName.trim().length > 50) {
    errors.fullName = t("requiredName");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = t("invalidEmail");
  }

  if (!/^\d{10}$/.test(values.phone.trim())) {
    errors.phone = t("invalidPhone");
  }

  if (values.password.length < 6) {
    errors.password = t("passwordMinLength");
  }

  if (values.password !== values.confirmPassword) {
    errors.confirmPassword = t("passwordMismatch");
  }

  return errors;
}
