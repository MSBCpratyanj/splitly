import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const TOKEN_KEY = "splitly_token";

/** Server address: EXPO_PUBLIC_API_URL, else the emulator's route to your computer. */
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ||
  (Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://localhost:8000")
).replace(/\/$/, "");

// The token lives in the phone's secure storage (Keychain on iPhone, Keystore on Android), never in plain storage.
export const tokenStore = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (t: string) => SecureStore.setItemAsync(TOKEN_KEY, t),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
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
  const parts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") parts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(body);
  return parts.join(" ") || "Something went wrong.";
}

let onUnauthorized: (() => void) | null = null;
/** The auth provider registers this so an expired token sends the person back to Login. */
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

export async function api<T = unknown>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = options.auth === false ? null : await tokenStore.get();
  if (token) headers.Authorization = `Token ${token}`;
  let res: Response;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    res = await fetch(`${API_URL}/api${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch {
    throw new ApiError(0, "Can't reach Splitly. Check your internet connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) {
      await tokenStore.clear();
      onUnauthorized?.();
    }
    throw new ApiError(res.status, res.status === 429 ? "Too many tries. Wait a minute and try again." : errorMessage(data));
  }
  return data as T;
}
