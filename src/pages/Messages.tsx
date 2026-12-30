import { useCallback, useMemo, useState } from "react";
import { ArrowLeft, Lock, MessageSquarePlus, Search } from "lucide-react";
import { api, type ApiError } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useQueryState } from "../lib/useQueryState";
import { ago } from "../lib/format";
import { useToast } from "../components/ui/Toast";
import { Empty, ErrorState } from "../components/ui/Kit";
import { Badge } from "../components/ui/Status";
import { ACCEPT, ConnectionBadge, Thread, useMessageStream, type Message, type StreamEvent } from "../components/messaging/Chat";

type Item = {
  employeeId: string;
  name: string;
  employeeCode: string;
  jobTitle: string | null;
  department: string | null;
  status: string;
  online: boolean;
  conversationId: string | null;
  lastMessageAt: string | null;
  lastMessage: string | null;
  lastFromMe: boolean;
  unread: number;
};
type Settings = { attachmentMaxMb: number; allowedAttachmentTypes: string[] };

const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/**
 * Administrator inbox: one private conversation per employee. There are no group or shared channels; selecting an
 * employee loads only that conversation's history.
 */
export default function MessagesPage() {
  const toast = useToast();
  const { values, set } = useQueryState(["employee"] as const);
  const list = useApi<{ items: Item[]; unread: number }>("/api/admin/messages/conversations");
  const settings = useApi<Settings>("/api/admin/messages/settings");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState<Message[] | null>(null);
  const bus = useMemo(() => new EventTarget(), []);

  const onEvent = useCallback(
    (e: StreamEvent) => {
      bus.dispatchEvent(new CustomEvent("event", { detail: e }));
      if (e.type === "message")
        list.setData((d) => {
          if (!d) return d;
          const items = d.items.map((i) =>
            i.conversationId === e.message.conversationId
              ? {
                  ...i,
                  lastMessageAt: e.message.createdAt,
                  lastMessage: e.message.kind === "ATTACHMENT" ? `📎 ${e.message.body ?? e.message.attachments[0]?.filename ?? "Attachment"}` : e.message.body,
                  lastFromMe: e.message.senderSide === "ADMIN",
                  unread: e.message.senderSide === "WORKER" && values.employee !== i.employeeId ? i.unread + 1 : i.unread,
                }
              : i,
          );
          items.sort((a, b) => (b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0) - (a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0) || a.name.localeCompare(b.name));
          return { ...d, items };
        });
    },
    [bus, list, values.employee],
  );
  const conn = useMessageStream("/api/admin/messages/stream", onEvent);

  const items = list.data?.items ?? [];
  const active = items.find((i) => i.employeeId === values.employee) ?? null;
  const filtered = q.trim() ? items.filter((i) => `${i.name} ${i.employeeCode} ${i.department ?? ""} ${i.jobTitle ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : items;

  const open = (i: Item) => {
    set({ employee: i.employeeId });
    if (i.unread) list.setData((d) => d && { ...d, items: d.items.map((x) => (x.employeeId === i.employeeId ? { ...x, unread: 0 } : x)) });
  };
  const start = async (i: Item) => {
    try {
      const r = await api.post<{ conversationId: string }>("/api/admin/messages/conversations", { employeeId: i.employeeId });
      list.setData((d) => d && { ...d, items: d.items.map((x) => (x.employeeId === i.employeeId ? { ...x, conversationId: r.conversationId } : x)) });
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const runSearch = async () => {
    if (q.trim().length < 2) return setSearch(null);
    try {
      setSearch((await api.get<{ results: Message[] }>(`/api/admin/messages/search?q=${encodeURIComponent(q.trim())}`)).results);
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  };
  const nameOf = (conversationId: string) => items.find((i) => i.conversationId === conversationId);
  const s = settings.data;
  const accept = (s?.allowedAttachmentTypes ?? ["pdf", "jpg", "png", "docx"]).map((t) => ACCEPT[t]).join(",");

  return (
    <div className="-mx-4 -my-6 sm:-mx-6 lg:-mx-8 lg:-my-8">
      <div className="grid h-[calc(100svh-4rem)] lg:grid-cols-[22rem_1fr]">
        {/* Employee list */}
        <aside className={`min-h-0 flex-col border-r border-line bg-surface ${active ? "hidden lg:flex" : "flex"}`} aria-label="Employees">
          <div className="border-b border-line-soft p-4">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-serif text-2xl">Messages</h1>
              <ConnectionBadge state={conn} />
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft"><Lock aria-hidden className="size-3" /> Private one-to-one conversations. Employees never see each other.</p>
            <form className="relative mt-3" onSubmit={(e) => (e.preventDefault(), void runSearch())}>
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input type="search" className="input h-9 pl-9 text-sm" placeholder="Filter employees · Enter to search messages" aria-label="Filter employees or search messages" value={q} onChange={(e) => (setQ(e.target.value), !e.target.value && setSearch(null))} />
            </form>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {search ? (
              <div>
                <p className="flex items-center justify-between px-4 py-2 text-xs font-semibold text-ink-soft">
                  {search.length} message{search.length === 1 ? "" : "s"} found <button className="underline" onClick={() => setSearch(null)}>Clear</button>
                </p>
                <ul className="divide-y divide-line-soft">
                  {search.map((m) => {
                    const who = nameOf(m.conversationId);
                    return (
                      <li key={m.id}>
                        <button className="block w-full px-4 py-3 text-left hover:bg-cream" onClick={() => who && (open(who), setSearch(null))}>
                          <span className="block text-xs font-semibold text-terracotta-ink">{who?.name ?? "Employee"} · {ago(m.createdAt)}</span>
                          <span className="line-clamp-2 text-sm">{m.body ?? m.attachments[0]?.filename}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : list.error ? (
              <ErrorState error={list.error} onRetry={list.reload} />
            ) : !list.data ? (
              <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-14" />)}</div>
            ) : filtered.length === 0 ? (
              <Empty title="No employees">Invite employees from Staff to start private conversations.</Empty>
            ) : (
              <ul>
                {filtered.map((i) => (
                  <li key={i.employeeId}>
                    <button
                      onClick={() => open(i)}
                      aria-current={values.employee === i.employeeId}
                      className={`flex w-full items-center gap-3 border-b border-line-soft px-4 py-3 text-left transition-colors hover:bg-cream ${values.employee === i.employeeId ? "bg-cream" : ""}`}
                    >
                      <span className="relative shrink-0">
                        <span className="flex size-10 items-center justify-center rounded-full bg-peach text-sm font-bold text-terracotta-ink">{initials(i.name)}</span>
                        {i.online && <span className="absolute bottom-0 right-0 size-3 rounded-full bg-success ring-2 ring-surface" title="Online" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate ${i.unread ? "font-bold" : "font-semibold"}`}>{i.name}</span>
                          {i.lastMessageAt && <span className="shrink-0 text-[0.7rem] text-ink-faint">{ago(i.lastMessageAt)}</span>}
                        </span>
                        <span className="flex items-center justify-between gap-2">
                          <span className={`truncate text-xs ${i.unread ? "text-ink" : "text-ink-soft"}`}>
                            {i.status !== "ACTIVE" ? <Badge tone={i.status === "SUSPENDED" ? "danger" : "neutral"} dot={false}>{i.status.toLowerCase()}</Badge> : i.lastMessage ? `${i.lastFromMe ? "You: " : ""}${i.lastMessage}` : i.conversationId ? "No messages yet" : (i.jobTitle ?? "Start a conversation")}
                          </span>
                          {i.unread > 0 && <span className="tabular shrink-0 rounded-full bg-coral px-1.5 text-[0.7rem] font-bold text-cocoa" aria-label={`${i.unread} unread`}>{i.unread}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Conversation */}
        <section className={`min-h-0 flex-col bg-ivory ${active ? "flex" : "hidden lg:flex"}`} aria-label="Conversation">
          {!active ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <Empty title="Select an employee">Each employee has one private conversation with the administration.</Empty>
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-line bg-surface px-3 py-3 sm:px-5">
                <button className="btn btn-ghost btn-icon btn-sm lg:hidden" aria-label="Back to employees" onClick={() => set({ employee: null })}>
                  <ArrowLeft aria-hidden className="size-4" />
                </button>
                <span className="flex size-9 items-center justify-center rounded-full bg-peach text-xs font-bold text-terracotta-ink">{initials(active.name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{active.name}</p>
                  <p className="truncate text-xs text-ink-soft">
                    {active.online ? "Online" : "Offline"} · {active.employeeCode}
                    {active.jobTitle ? ` · ${active.jobTitle}` : ""}
                  </p>
                </div>
                <ConnectionBadge state={conn} />
              </header>
              {active.conversationId ? (
                <Thread
                  key={active.conversationId}
                  conversationId={active.conversationId}
                  bus={bus}
                  accept={accept}
                  maxMb={s?.attachmentMaxMb ?? 10}
                  emptyText={`No messages yet. Messages here are visible only to ${active.name} and authorised administrators.`}
                  disabledReason={active.status === "SUSPENDED" || active.status === "DEACTIVATED" ? `${active.name}'s account is ${active.status.toLowerCase()}. Reactivate it in Staff to send messages.` : null}
                  endpoints={{
                    list: (before) => `/api/admin/messages/conversations/${active.conversationId}/messages${before ? `?before=${before}` : ""}`,
                    send: `/api/admin/messages/conversations/${active.conversationId}/messages`,
                    upload: `/api/admin/messages/conversations/${active.conversationId}/attachments`,
                    read: (upTo) => api.patch(`/api/admin/messages/conversations/${active.conversationId}/read`, { upTo }),
                    attachment: (id) => `/api/admin/messages/attachments/${id}`,
                  }}
                />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                  <p className="max-w-sm text-sm text-ink-soft">There is no conversation with {active.name} yet. It will be private to {active.name} and authorised administrators.</p>
                  <button className="btn btn-primary" onClick={() => void start(active)} disabled={active.status === "SUSPENDED" || active.status === "DEACTIVATED"}>
                    <MessageSquarePlus aria-hidden className="size-4" /> Start conversation
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
