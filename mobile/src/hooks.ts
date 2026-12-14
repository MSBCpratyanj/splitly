import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { api } from "./api";

/**
 * Load `path` from the API, and again whenever the screen comes back into focus
 * (so data changed on another screen is fresh). `refresh` is for pull-to-refresh.
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const loaded = useRef(false);

  const load = useCallback(async (pull = false) => {
    if (!path) return;
    if (pull) setRefreshing(true);
    try {
      setData(await api<T>(path));
      setError("");
      loaded.current = true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load.");
    } finally {
      setRefreshing(false);
    }
  }, [path]);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  return { data, error, loading: !loaded.current && !error, refreshing, refresh: () => load(true), reload: () => load(), setData };
}
