export interface LoginRequest {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export interface AuthSession {
  accessToken: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    role: "CUSTOMER" | "ADMIN";
    status: "ACTIVE" | "SUSPENDED";
  };
}

export interface AuthApiError {
  code:
    | "INVALID_CREDENTIALS"
    | "EMAIL_ALREADY_EXISTS"
    | "ACCOUNT_ALREADY_EXISTS"
    | "VALIDATION_ERROR"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "NETWORK_ERROR";
  message?: string;
}
