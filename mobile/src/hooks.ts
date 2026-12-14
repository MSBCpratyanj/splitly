import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

/**
 * Run `effect` when the screen is showing: when it first appears, and each time you come back to it.
 * Pass a stable function (useCallback). Unlike useFocusEffect, this reads whether the screen is focused
 * right now, so it can't miss the first focus. It did after signing up: the app swaps from the sign-up
 * screens to Home so fast that Home's focus event fired before it was listening, and Home kept spinning.
 */
export function useOnFocus(effect: () => unknown) {
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) effect();
  }, [focused, effect]);
}

/**
 * Load `path` from the API, and again whenever the screen comes back into focus
 * (so data changed on another screen is fresh). `refresh` is for pull-to-refresh.
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (!path) return;
    if (pull) setRefreshing(true);
    try {
      setData(await api<T>(path));
      setError("");
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load.");
    } finally {
      setRefreshing(false);
    }
  }, [path]);

  useOnFocus(load);

  return { data, error, loading: !loaded && !error, refreshing, refresh: () => load(true), reload: () => load(), setData };
}
