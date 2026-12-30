import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Check, CheckCheck, Clock, FileText, Loader2, Paperclip, RotateCcw, Send, Wifi, WifiOff, X } from "lucide-react";
import { api, apiUrl, ApiError, upload, UNAUTHORIZED_EVENT } from "../../lib/api";

export type Attachment = { id: string; filename: string; mimeType: string; sizeBytes: number; isImage: boolean };
export type Message = {
  id: number;
  conversationId: string;
  senderSide: "ADMIN" | "WORKER";
  senderName: string | null;
  mine: boolean;
  kind: "TEXT" | "ATTACHMENT";
  body: string | null;
  clientMsgId: string;
  createdAt: string;
  status: "SENT" | "DELIVERED" | "READ";
  deliveredAt: string | null;
  readAt: string | null;
  attachments: Attachment[];
};
export type Receipt = { id: number; conversationId: string; status: Message["status"]; deliveredAt: string | null; readAt: string | null };
export type StreamEvent = { type: "message"; message: Message } | { type: "receipt"; receipt: Receipt };
export type ConnState = "connecting" | "live" | "reconnecting" | "offline";

/**
 * One server-sent-events connection per page. The server binds it to the signed-in account and only ever sends
 * rows that account may read; the browser reconnects automatically and resumes from the last event id.
 */
export function useMessageStream(path: string | null, onEvent: (e: StreamEvent) => void) {
  const [state, setState] = useState<ConnState>("connecting");
  const handler = useRef(onEvent);
  handler.current = onEvent;
  useEffect(() => {
    if (!path) return;
    let es: EventSource | null = null;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const open = () => {
      es = new EventSource(apiUrl(path), { withCredentials: true });
      es.addEventListener("ready", () => setState("live"));
      es.addEventListener("message", (e) => handler.current({ type: "message", message: JSON.parse((e as MessageEvent).data) }));
      es.addEventListener("receipt", (e) => handler.current({ type: "receipt", receipt: JSON.parse((e as MessageEvent).data) }));
      es.addEventListener("closed", (e) => {
        const reason = JSON.parse((e as MessageEvent).data).reason as string;
        es?.close();
        if (reason === "session-expired" || reason === "access-revoked" || reason === "signed-out") {
          closed = true;
          setState("offline");
          window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: reason === "session-expired" ? "SESSION_EXPIRED" : "UNAUTHENTICATED" }));
        } else {
          setState("reconnecting");
          retry = setTimeout(open, 2000);
        }
      });
      es.onerror = () => {
        if (closed) return;
        setState(navigator.onLine ? "reconnecting" : "offline");
      };
    };
    open();
    const online = () => setState((s) => (s === "offline" ? "reconnecting" : s));
    window.addEventListener("online", online);
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      es?.close();
      window.removeEventListener("online", online);
    };
  }, [path]);
  return state;
}

export function ConnectionBadge({ state }: { state: ConnState }) {
  const map = {
    live: { icon: Wifi, text: "Live", cls: "text-success" },
    connecting: { icon: Loader2, text: "Connecting…", cls: "text-ink-faint" },
    reconnecting: { icon: Loader2, text: "Reconnecting…", cls: "text-warning" },
    offline: { icon: WifiOff, text: "Offline", cls: "text-danger" },
  }[state];
  const Icon = map.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${map.cls}`} role="status" aria-live="polite">
      <Icon aria-hidden className={`size-3.5 ${state === "connecting" || state === "reconnecting" ? "animate-spin" : ""}`} /> {map.text}
    </span>
  );
}

export type ThreadEndpoints = {
  /** GET → { messages, hasMore } (worker endpoint also returns conversationId). */
  list: (before?: number) => string;
  send: string;
  upload: string;
  read: (upTo: number) => Promise<unknown>;
  attachment: (id: string) => string;
};

type Pending = { clientMsgId: string; body: string | null; file?: File; state: "sending" | "failed"; error?: string; createdAt: string };

const uuid = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0]! & (15 >> (Number(c) / 4)))).toString(16));
const time = (d: string) => new Date(d).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * A single private conversation. `bus` delivers realtime events for this conversation; messages are de-duplicated
 * by server id and client id, so reconnect replays and retried sends never show twice.
 */
export function Thread({
  conversationId,
  endpoints,
  bus,
  accept,
  maxMb,
  emptyText,
  disabledReason,
}: {
  conversationId: string;
  endpoints: ThreadEndpoints;
  bus: EventTarget;
  accept: string;
  maxMb: number;
  emptyText: string;
  disabledReason?: string | null;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastRead = useRef(0);

  const merge = useCallback((incoming: Message[]) => {
    setMessages((prev) => {
      const byId = new Map(prev.map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      return [...byId.values()].sort((a, b) => a.id - b.id);
    });
    // A confirmed message replaces its optimistic copy.
    setPending((p) => p.filter((x) => !incoming.some((m) => m.clientMsgId === x.clientMsgId)));
  }, []);

  // Load the latest page whenever the conversation changes (histories are never mixed).
  useEffect(() => {
    let live = true;
    setMessages([]);
    setPending([]);
    setLoading(true);
    setError(null);
    stick.current = true;
    lastRead.current = 0;
    api.get<{ messages: Message[]; hasMore: boolean }>(endpoints.list()).then(
      (r) => {
        if (!live) return;
        merge(r.messages);
        setHasMore(r.hasMore);
        setLoading(false);
      },
      (e: ApiError) => {
        if (!live) return;
        setError(e.message);
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Realtime events for this conversation only.
  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent<StreamEvent>).detail;
      if (ev.type === "message" && ev.message.conversationId === conversationId) merge([ev.message]);
      if (ev.type === "receipt" && ev.receipt.conversationId === conversationId)
        setMessages((prev) => prev.map((m) => (m.id === ev.receipt.id ? { ...m, status: ev.receipt.status, deliveredAt: ev.receipt.deliveredAt, readAt: ev.receipt.readAt } : m)));
    };
    bus.addEventListener("event", on);
    return () => bus.removeEventListener("event", on);
  }, [bus, conversationId, merge]);

  // Read receipts: everything from the other side up to the newest visible message.
  useEffect(() => {
    const newest = [...messages].reverse().find((m) => !m.mine);
    if (!newest || newest.id <= lastRead.current || newest.readAt || document.visibilityState !== "visible") return;
    lastRead.current = newest.id;
    endpoints.read(newest.id).catch(() => {
      lastRead.current = 0;
    });
  }, [messages, endpoints]);
  useEffect(() => {
    const vis = () => document.visibilityState === "visible" && setMessages((m) => [...m]);
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);

  // Scroll: stay at the bottom for new messages; keep position when older ones are prepended.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keepOffset.current !== null) {
      el.scrollTop = el.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  const older = async () => {
    if (!messages.length) return;
    setLoadingOlder(true);
    keepOffset.current = (scroller.current?.scrollHeight ?? 0) - (scroller.current?.scrollTop ?? 0);
    try {
      const r = await api.get<{ messages: Message[]; hasMore: boolean }>(endpoints.list(messages[0]!.id));
      merge(r.messages);
      setHasMore(r.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  };

  const deliver = async (p: Pending) => {
    setPending((list) => list.map((x) => (x.clientMsgId === p.clientMsgId ? { ...x, state: "sending", error: undefined } : x)));
    try {
      let m: Message;
      if (p.file) {
        const form = new FormData();
        form.append("clientMsgId", p.clientMsgId);
        if (p.body) form.append("caption", p.body);
        form.append("file", p.file);
        m = (await upload<{ message: Message }>(endpoints.upload, form)).message;
      } else m = (await api.post<{ message: Message }>(endpoints.send, { body: p.body, clientMsgId: p.clientMsgId })).message;
      merge([m]);
    } catch (e) {
      const err = e as ApiError;
      // Validation errors will not succeed on retry: show them, keep the draft out of the queue.
      setPending((list) => list.map((x) => (x.clientMsgId === p.clientMsgId ? { ...x, state: "failed", error: err.message } : x)));
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body && !file) return;
    if (file && file.size > maxMb * 1048576) {
      setError(`Attachments can be at most ${maxMb} MB.`);
      return;
    }
    const p: Pending = { clientMsgId: uuid(), body: body || null, file: file ?? undefined, state: "sending", createdAt: new Date().toISOString() };
    setPending((list) => [...list, p]);
    setText("");
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setError(null);
    stick.current = true;
    void deliver(p);
  };

  const groups = useMemo(() => {
    const out: { day: string; items: Message[] }[] = [];
    for (const m of messages) {
      const d = day(m.createdAt);
      if (out.at(-1)?.day !== d) out.push({ day: d, items: [] });
      out.at(-1)!.items.push(m);
    }
    return out;
  }, [messages]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        aria-live="polite"
        aria-label="Messages"
      >
        {hasMore && (
          <div className="mb-3 text-center">
            <button className="btn btn-ghost btn-sm" onClick={() => void older()} disabled={loadingOlder}>
              {loadingOlder ? "Loading…" : "Load earlier messages"}
            </button>
          </div>
        )}
        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className={`skeleton h-12 w-2/3 ${i % 2 ? "ml-auto" : ""}`} />)}</div>
        ) : messages.length === 0 && pending.length === 0 ? (
          <p className="py-16 text-center text-sm text-ink-soft">{emptyText}</p>
        ) : null}
        {groups.map((g) => (
          <div key={g.day}>
            <p className="my-3 text-center text-[0.7rem] font-semibold uppercase tracking-wide text-ink-faint">{g.day}</p>
            <ul className="space-y-2">
              {g.items.map((m) => (
                <Bubble key={m.id} m={m} attachmentUrl={endpoints.attachment} />
              ))}
            </ul>
          </div>
        ))}
        {pending.length > 0 && (
          <ul className="mt-2 space-y-2">
            {pending.map((p) => (
              <li key={p.clientMsgId} className="flex justify-end">
                <div className={`max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm sm:max-w-[70%] ${p.state === "failed" ? "border border-danger/40 bg-danger-bg text-ink" : "bg-burgundy/80 text-ivory"}`}>
                  {p.file && <p className="flex items-center gap-1.5 font-semibold"><Paperclip aria-hidden className="size-3.5" /> {p.file.name}</p>}
                  {p.body && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{p.body}</p>}
                  <p className="mt-1 flex items-center justify-end gap-1 text-[0.7rem] opacity-80">
                    {p.state === "sending" ? (
                      <><Clock aria-hidden className="size-3" /> Sending…</>
                    ) : (
                      <>
                        <AlertCircle aria-hidden className="size-3 text-danger" /> <span className="text-danger">{p.error ?? "Not sent"}</span>
                        <button type="button" className="ml-2 inline-flex items-center gap-1 font-semibold underline" onClick={() => void deliver(p)}>
                          <RotateCcw aria-hidden className="size-3" /> Retry
                        </button>
                        <button type="button" className="ml-1 underline" onClick={() => setPending((l) => l.filter((x) => x.clientMsgId !== p.clientMsgId))}>
                          Discard
                        </button>
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className="border-t border-line-soft bg-surface p-2.5 sm:p-3">
        {error && <p role="alert" className="mb-2 text-xs text-danger">{error}</p>}
        {disabledReason ? (
          <p className="px-2 py-2 text-sm text-ink-soft">{disabledReason}</p>
        ) : (
          <>
            {file && (
              <p className="mb-2 flex items-center gap-2 rounded-lg bg-cream px-3 py-1.5 text-xs">
                <Paperclip aria-hidden className="size-3.5" /> <span className="min-w-0 flex-1 truncate">{file.name}</span> <span className="text-ink-faint">{size(file.size)}</span>
                <button type="button" aria-label="Remove attachment" onClick={() => (setFile(null), fileInput.current && (fileInput.current.value = ""))}>
                  <X aria-hidden className="size-3.5" />
                </button>
              </p>
            )}
            <div className="flex items-end gap-2">
              <input ref={fileInput} type="file" accept={accept} className="sr-only" id={`file-${conversationId}`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <label htmlFor={`file-${conversationId}`} className="btn btn-ghost btn-icon shrink-0 cursor-pointer" title={`Attach a file (max ${maxMb} MB)`}>
                <Paperclip aria-hidden className="size-4" />
                <span className="sr-only">Attach a file</span>
              </label>
              <label className="sr-only" htmlFor={`msg-${conversationId}`}>Message</label>
              <textarea
                id={`msg-${conversationId}`}
                className="textarea max-h-40 min-h-[2.5rem] flex-1 resize-none py-2"
                rows={1}
                maxLength={4000}
                placeholder="Write a private message…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    (e.currentTarget.form as HTMLFormElement).requestSubmit();
                  }
                }}
              />
              <button type="submit" className="btn btn-primary btn-icon shrink-0" aria-label="Send" disabled={!text.trim() && !file}>
                <Send aria-hidden className="size-4" />
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

function Bubble({ m, attachmentUrl }: { m: Message; attachmentUrl: (id: string) => string }) {
  const Tick = m.status === "READ" ? CheckCheck : m.status === "DELIVERED" ? CheckCheck : Check;
  return (
    <li className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-[var(--shadow-card)] sm:max-w-[70%] ${m.mine ? "rounded-br-md bg-burgundy text-ivory" : "rounded-bl-md border border-line bg-surface text-ink"}`}>
        {!m.mine && m.senderName && <p className="mb-0.5 text-[0.7rem] font-semibold text-terracotta-ink">{m.senderName}</p>}
        {m.attachments.map((a) =>
          a.isImage ? (
            <a key={a.id} href={apiUrl(attachmentUrl(a.id))} target="_blank" rel="noopener" className="mb-1.5 block overflow-hidden rounded-lg">
              <img src={apiUrl(attachmentUrl(a.id) + "?inline=1")} alt={a.filename} loading="lazy" className="max-h-64 w-auto max-w-full object-contain" />
            </a>
          ) : (
            <a key={a.id} href={apiUrl(attachmentUrl(a.id))} className={`mb-1.5 flex items-center gap-2 rounded-lg px-3 py-2 ${m.mine ? "bg-ivory/10 hover:bg-ivory/20" : "bg-cream hover:bg-peach"}`}>
              <FileText aria-hidden className="size-5 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{a.filename}</span>
                <span className="text-xs opacity-75">{size(a.sizeBytes)} · download</span>
              </span>
            </a>
          ),
        )}
        {m.body && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body}</p>}
        <p className={`mt-1 flex items-center justify-end gap-1 text-[0.7rem] ${m.mine ? "text-ivory/70" : "text-ink-faint"}`}>
          <time dateTime={m.createdAt}>{time(m.createdAt)}</time>
          {m.mine && (
            <span className={`inline-flex items-center gap-0.5 ${m.status === "READ" ? "text-gold" : ""}`} title={m.status === "READ" ? `Read ${m.readAt ? time(m.readAt) : ""}` : m.status === "DELIVERED" ? "Delivered" : "Sent"}>
              <Tick aria-hidden className="size-3.5" />
              <span className="sr-only">{m.status.toLowerCase()}</span>
            </span>
          )}
        </p>
      </div>
    </li>
  );
}

export const ACCEPT: Record<string, string> = {
  pdf: ".pdf,application/pdf",
  jpg: ".jpg,.jpeg,image/jpeg",
  png: ".png,image/png",
  docx: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
