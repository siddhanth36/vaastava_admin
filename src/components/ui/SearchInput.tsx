import { useEffect, useState } from "react";
import { Search } from "lucide-react";

/** Local typing state, committed (debounced) to the URL-backed filter. */
export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    if (v === value) return;
    const t = setTimeout(() => onChange(v.trim()), 300);
    return () => clearTimeout(t);
  }, [v, value, onChange]);
  return (
    <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
      <input type="search" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input pl-9" />
    </div>
  );
}
