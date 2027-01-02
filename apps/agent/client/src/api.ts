export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body != null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 204 && response.ok) return undefined as T;

  const contentType = response.headers.get("Content-Type") ?? "";
  const isJson = contentType.includes("application/json") || contentType.includes("+json");
  const isAccessResponse = response.redirected ||
    (response.status >= 300 && response.status < 400) ||
    response.status === 401 ||
    response.status === 403 ||
    contentType.includes("text/html");

  if (!response.ok || response.redirected || !isJson) {
    if (isAccessResponse) {
      throw new ApiError(
        "Your Cloudflare Access session is not authorized for this request. Please sign in again.",
        response.status,
      );
    }
    const body = isJson
      ? await response.json().catch(() => null) as { error?: string } | null
      : null;
    throw new ApiError(body?.error ?? `HTTP ${response.status}`, response.status);
  }

  const body = await response.json().catch(() => null) as T | null;
  if (body === null) {
    throw new ApiError("The server returned an invalid JSON response", response.status);
  }
  return body;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}
