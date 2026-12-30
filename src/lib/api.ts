const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown> & { field?: string },
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Fired on any 401 so the auth layer can send the admin back to sign-in. */
export const UNAUTHORIZED_EVENT = "vaastava:unauthorized";

async function raw(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  try {
    return await fetch(BASE + path, {
      method,
      credentials: "include",
      signal,
      headers: {
        Accept: "application/json",
        // Required by the API on state-changing requests (CSRF defence).
        "X-Requested-With": "vaastava-admin",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "NETWORK", "Cannot reach the server. Check your connection.");
  }
}

export async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await raw(method, path, body, signal);
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error ?? {};
    if (res.status === 401 && !path.startsWith("/api/admin/auth/login") && !path.startsWith("/api/admin/auth/password"))
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: e.code }));
    throw new ApiError(res.status, e.code ?? `HTTP_${res.status}`, e.message ?? "Something went wrong.", e.details, e.fields ?? {});
  }
  return json as T;
}

export const api = {
  get: <T,>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal),
  post: <T,>(path: string, body: unknown = {}) => request<T>("POST", path, body),
  patch: <T,>(path: string, body: unknown) => request<T>("PATCH", path, body),
  put: <T,>(path: string, body: unknown) => request<T>("PUT", path, body),
  del: <T,>(path: string) => request<T>("DELETE", path),
};

/** Builds a query string, dropping empty values. */
export function qs(params: Record<string, string | number | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Downloads an authenticated file (CSV export, floor plan) without exposing a URL. */
export async function download(path: string, open = false) {
  const res = await raw("GET", path);
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error ?? {};
    if (res.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: e.code }));
    throw new ApiError(res.status, e.code ?? "DOWNLOAD_FAILED", e.message ?? "Download failed.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const name = decodeURIComponent(/filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "download");
  if (open) {
    window.open(url, "_blank", "noopener");
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Multipart upload (attachments, photos) with the session cookie and CSRF header. */
export async function upload<T>(path: string, form: FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { method: "POST", credentials: "include", headers: { Accept: "application/json", "X-Requested-With": "vaastava-admin" }, body: form });
  } catch {
    throw new ApiError(0, "NETWORK", "Cannot reach the server. Check your connection.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error ?? {};
    if (res.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: e.code }));
    throw new ApiError(res.status, e.code ?? `HTTP_${res.status}`, e.message ?? "Upload failed.", e.details, e.fields ?? {});
  }
  return json as T;
}

export const apiUrl = (path: string) => BASE + path;
