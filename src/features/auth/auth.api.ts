import type {
  AuthApiError,
  AuthSession,
  LoginRequest,
  RegisterRequest,
} from "./auth.types";

const TOKEN_KEY = "fashion-house-access-token";

interface ApiErrorBody {
  code?: AuthApiError["code"];
  message?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw {
      code: "NETWORK_ERROR",
      message: "Unable to reach the authentication service",
    } satisfies AuthApiError;
  }
  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const body = (
    isJson ? await response.json().catch(() => ({})) : {}
  ) as T & ApiErrorBody;
  if (!response.ok) {
    throw {
      code:
        body.code ??
        (response.status >= 500 || !isJson
          ? "NETWORK_ERROR"
          : "INVALID_CREDENTIALS"),
      message: body.message,
    } satisfies AuthApiError;
  }
  return body;
}

export async function login(requestData: LoginRequest): Promise<AuthSession> {
  const session = await request<AuthSession>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: requestData.email,
      password: requestData.password,
    }),
  });
  localStorage.setItem(TOKEN_KEY, session.accessToken);
  return session;
}

export async function register(
  requestData: RegisterRequest,
): Promise<{ email: string }> {
  return request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: requestData.fullName,
      email: requestData.email,
      phone: requestData.phone,
      password: requestData.password,
    }),
  });
}

export async function restoreSession(): Promise<AuthSession | undefined> {
  const accessToken = localStorage.getItem(TOKEN_KEY);
  if (!accessToken) return undefined;
  try {
    const response = await request<{ user: AuthSession["user"] }>(
      "/api/auth/me",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    return { accessToken, user: response.user };
  } catch {
    localStorage.removeItem(TOKEN_KEY);
    return undefined;
  }
}

export function logout(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function getAccessToken(): string | undefined {
  return localStorage.getItem(TOKEN_KEY) ?? undefined;
}

export async function updateMyProfileApi(payload: {
  fullName: string;
  phone: string;
}): Promise<AuthSession["user"]> {
  const accessToken = getAccessToken();
  const res = await request<{ user: AuthSession["user"] }>("/api/users/me", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken ?? ""}` },
    body: JSON.stringify(payload),
  });
  return res.user;
}

export async function changeMyPasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const accessToken = getAccessToken();
  await request<{ ok: boolean }>("/api/users/me/change-password", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken ?? ""}` },
    body: JSON.stringify(payload),
  });
}
