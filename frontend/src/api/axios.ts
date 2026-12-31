import axios, { AxiosError, AxiosHeaders } from "axios";
import { ApiClientError } from "@/api/apiError";
import { useAuthStore } from "@/auth/authStore";
import type { ApiErrorBody } from "@/types/api";
import { env } from "@/utils/env";

declare module "axios" {
  interface AxiosRequestConfig {
    /**
     * Send this request without the stored bearer token. For endpoints that
     * establish a session (login, registration): a token left over from a
     * previous one has no say in whether they succeed.
     */
    skipAuth?: boolean;
  }
}

/**
 * The 401 codes that mean "the token you sent is no longer good" (RFC-002).
 * Matched by code, never by message. Anything else — wrong credentials, 403,
 * 5xx, a network failure — says nothing about the token and leaves it alone.
 */
const REJECTED_TOKEN_CODES: ReadonlySet<string> = new Set([
  "AUTH_TOKEN_EXPIRED",
  "identity.token.invalid",
  "identity.session.revoked",
  // A public endpoint that needed an identity after all (a signed-in player
  // resuming): the token authenticated nobody.
  "auth.unauthorized",
  // The code before AUTH_TOKEN_EXPIRED. Frontend and backend deploy
  // separately, so this client may briefly face an older server.
  "identity.token.expired"
]);

export const SESSION_EXPIRED_MESSAGE = "Your previous session has expired. Please sign in again.";

/**
 * The single HTTP client. Centralizes the base URL, JWT injection, timeout,
 * and error mapping — components never import axios and never see a raw
 * AxiosError. Retries are deliberately NOT configured here: TanStack Query
 * owns the retry policy (Providers.tsx), so requests are never retried twice
 * at two layers.
 */
export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 10_000,
  headers: { "Content-Type": "application/json" }
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token && !config.skipAuth) {
    const headers = AxiosHeaders.from(config.headers);
    headers.set("Authorization", `Bearer ${token}`);
    config.headers = headers;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorBody>) => {
    throw toApiClientError(error);
  }
);

function toApiClientError(error: AxiosError<ApiErrorBody>): ApiClientError {
  const status = error.response?.status ?? null;
  const body = error.response?.data;
  const retryAfterSeconds = parseRetryAfter(error.response?.headers["retry-after"]);

  // A rejected token means the server-side identity session is gone
  // (revoked or expired — RFC-002). Clear local auth so RequireAuth routes
  // back to the login page — but only the token this request carried: a
  // late 401 for an old token must not end the session that replaced it.
  const sentToken = bearerTokenOf(error);
  const tokenRejected =
    status === 401 &&
    sentToken !== null &&
    body?.code !== undefined &&
    REJECTED_TOKEN_CODES.has(body.code);
  if (tokenRejected) {
    useAuthStore.getState().expireSession(sentToken);
  }

  if (body?.code && body.message) {
    return new ApiClientError(
      body.code,
      tokenRejected ? SESSION_EXPIRED_MESSAGE : body.message,
      status,
      body.fieldErrors ?? [],
      body.correlationId ?? null,
      retryAfterSeconds
    );
  }
  if (status !== null) {
    return new ApiClientError(
      `http.${status}`,
      `Request failed with status ${status}`,
      status,
      [],
      null,
      retryAfterSeconds
    );
  }
  if (error.code === "ECONNABORTED") {
    return new ApiClientError("network.timeout", "The server took too long to respond.", null);
  }
  return new ApiClientError("network.unavailable", "Cannot reach the server.", null);
}

/** The bearer token the failed request was sent with, if any. */
function bearerTokenOf(error: AxiosError): string | null {
  const header = error.config?.headers.get("Authorization");
  return typeof header === "string" && header.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;
}

/** The backend (Phase 3 PR #3) always sends a whole-seconds Retry-After. */
function parseRetryAfter(header: unknown): number | null {
  if (typeof header !== "string") {
    return null;
  }
  const seconds = Number.parseInt(header, 10);
  return Number.isNaN(seconds) ? null : seconds;
}
