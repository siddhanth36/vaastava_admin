import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";

/** Fetches `path` (null = skip). Re-fetches when the path changes; `reload` refreshes in place. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [tick, setTick] = useState(0);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    // Keep showing the previous page's data while the next one loads (no flash).
    if (last.current !== path) setLoading(true);
    last.current = path;
    api.get<T>(path, ctrl.signal).then(
      (d) => {
        setData(d);
        setError(null);
        setLoading(false);
      },
      (e) => {
        if ((e as Error).name === "AbortError") return;
        setError(e as ApiError);
        setLoading(false);
      },
    );
    return () => ctrl.abort();
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload, setData };
}
