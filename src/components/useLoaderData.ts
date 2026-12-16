import { useMemo } from "preact/hooks";

let cache: {
  pathname?: string;
  params?: Record<string, string>;
  data?: any
} | null = null;

function getLoaderData() {
  if (cache) return cache;
  if (typeof document === "undefined") return null;
  const el = document.getElementById("__DATA__");
  if (!el?.textContent) return null;

  try {
    cache = JSON.parse(el.textContent);
    return cache;
  } catch {
    return null;
  }
}

export function useLoaderData<T = any>(): T | undefined {
  return useMemo(() => {
    const payload = getLoaderData();
    return payload?.data as T | undefined;
  }, []);
}
