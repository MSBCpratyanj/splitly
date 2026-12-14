const TOKEN_KEY = "splitly_token";

/**
 * Where the API lives. Empty in development (Vite proxies /api to Django on the same address).
 * When the website is hosted apart from the API (e.g. two Render services), build it with
 * VITE_API_URL=https://your-api.onrender.com
 */
export const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").replace(/\/$/, "");

/** Full address for an API path the server gives back as "/api/...", e.g. a profile photo. */
export const apiAsset = (url: string) => (url.startsWith("/") ? `${API_BASE}${url}` : url);

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Turn a DRF error body ({field: ["msg"]} or {detail: "msg"}) into one readable line. */
function errorMessage(body: unknown): string {
  if (!body || typeof body !== "object") return "Something went wrong.";
  const parts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") parts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(body);
  return parts.join(" ") || "Something went wrong.";
}

export async function api<T = unknown>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Token ${token}`;
  const res = await fetch(`${API_BASE}/api${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) tokenStore.clear();
    throw new ApiError(res.status, errorMessage(data));
  }
  return data as T;
}

function authHeaders(): Record<string, string> {
  const token = tokenStore.get();
  return token ? { Authorization: `Token ${token}` } : {};
}

async function failFrom(res: Response): Promise<never> {
  const data = await res.json().catch(() => null);
  if (res.status === 401) tokenStore.clear();
  throw new ApiError(res.status, errorMessage(data));
}

/** Upload a file as multipart/form-data under the field name "file". */
export async function apiUpload<T = unknown>(path: string, file: File, fields: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const res = await fetch(`${API_BASE}/api${path}`, { method: "POST", headers: authHeaders(), body: form });
  if (!res.ok) return failFrom(res);
  return (await res.json()) as T;
}

/** Fetch a protected file (receipt, CSV). Needs the token, so a plain <a href> or <img src> can't be used. */
export async function apiBlob(path: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/api${path}`, { headers: authHeaders() });
  if (!res.ok) return failFrom(res);
  return res.blob();
}

export async function downloadFile(path: string, filename: string) {
  const url = URL.createObjectURL(await apiBlob(path));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
