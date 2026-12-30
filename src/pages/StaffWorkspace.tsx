import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router-dom";
import { Bell, KeyRound, Lock, LogOut, MessagesSquare } from "lucide-react";
import { api } from "../lib/api";
import { useApi } from "../lib/useApi";
import { useAuth } from "../auth/AuthContext";
import { ago } from "../lib/format";
import { ACCEPT, ConnectionBadge, Thread, useMessageStream, type StreamEvent } from "../components/messaging/Chat";
import Settings from "./Settings";

type Me = { profile: { full_name: string; employee_code: string; job_title: string | null } | null; conversationId: string | null };
type Notif = { items: { id: number; kind: string; title: string; created_at: string; read_at: string | null }[]; unread: number };

/**
 * The employee workspace. An employee has exactly one conversation — with "Admin". There is no list of other
 * people, no group channel and no CRM module here; the server refuses all of those for STAFF accounts anyway.
 */
export default function StaffWorkspace() {
  const { me, logout } = useAuth();
  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-cocoa text-ivory">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-3 px-4">
          <Link to="/" className="font-serif text-xl">Vaastava</Link>
          <span className="t-label text-gold/80">Staff</span>
          <nav className="ml-4 flex gap-1" aria-label="Staff">
            <NavLink to="/" end className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm ${isActive ? "bg-ivory/10" : "text-ivory/70 hover:text-ivory"}`}>
              <MessagesSquare aria-hidden className="mr-1.5 inline size-4" />Messages
            </NavLink>
            <NavLink to="/account" className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm ${isActive ? "bg-ivory/10" : "text-ivory/70 hover:text-ivory"}`}>
              <KeyRound aria-hidden className="mr-1.5 inline size-4" />Account
            </NavLink>
          </nav>
          <span className="ml-auto hidden truncate text-sm text-ivory/70 sm:block">{me?.fullName}</span>
          <button className="rounded-lg p-2 text-ivory/70 hover:text-ivory" onClick={() => void logout()} aria-label="Sign out">
            <LogOut aria-hidden className="size-4" />
          </button>
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-4xl min-h-0 flex-1 flex-col">
        <Routes>
          <Route path="/account" element={<div className="px-4 py-6"><Settings /></div>} />
          <Route path="*" element={<WorkerChat />} />
        </Routes>
      </main>
    </div>
  );
}

function WorkerChat() {
  const me = useApi<Me>("/api/staff/me");
  const settings = useApi<{ attachmentMaxMb: number; allowedAttachmentTypes: string[] }>("/api/staff/settings");
  const notes = useApi<Notif>("/api/staff/notifications");
  const [showNotes, setShowNotes] = useState(false);
  const bus = useMemo(() => new EventTarget(), []);
  const conversationId = me.data?.conversationId ?? null;

  const onEvent = useCallback(
    (e: StreamEvent) => {
      // The first message after an administrator opened the conversation reveals it.
      if (e.type === "message" && !conversationId) me.reload();
      if (e.type === "message" && !e.message.mine) notes.reload();
      bus.dispatchEvent(new CustomEvent("event", { detail: e }));
    },
    [bus, conversationId, me, notes],
  );
  const conn = useMessageStream("/api/staff/messages/stream", onEvent);
  useEffect(() => {
    document.title = "Messages · Vaastava";
  }, []);
  const accept = (settings.data?.allowedAttachmentTypes ?? ["pdf", "jpg", "png", "docx"]).map((t) => ACCEPT[t]).join(",");
  const unread = notes.data?.unread ?? 0;

  return (
    <div className="flex h-[calc(100svh-3.5rem)] flex-col bg-ivory sm:px-4 sm:py-4">
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden border-line bg-surface sm:rounded-2xl sm:border sm:shadow-[var(--shadow-card)]" aria-label="Conversation with Admin">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="flex size-9 items-center justify-center rounded-full bg-burgundy text-xs font-bold text-ivory">A</span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Admin</p>
            <p className="flex items-center gap-1 text-xs text-ink-soft"><Lock aria-hidden className="size-3" /> Private — only you and the administration can see this conversation</p>
          </div>
          <ConnectionBadge state={conn} />
          <div className="relative">
            <button className="btn btn-ghost btn-icon btn-sm relative" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} aria-expanded={showNotes} onClick={() => setShowNotes((v) => !v)}>
              <Bell aria-hidden className="size-4" />
              {unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-coral px-1 text-[0.65rem] font-bold text-cocoa">{unread}</span>}
            </button>
            {showNotes && (
              <div className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)]">
                {(notes.data?.items ?? []).length === 0 ? (
                  <p className="px-3 py-3 text-sm text-ink-soft">No notifications.</p>
                ) : (
                  <ul className="max-h-80 overflow-auto">
                    {notes.data!.items.map((n) => (
                      <li key={n.id} className={`rounded-lg px-3 py-2 text-sm ${n.read_at ? "text-ink-soft" : "font-semibold"}`}>
                        {n.title}
                        <span className="block text-xs font-normal text-ink-faint">{ago(n.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {unread > 0 && (
                  <button className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-terracotta-ink hover:bg-cream" onClick={() => api.patch("/api/staff/notifications/all/read", {}).then(notes.reload)}>
                    Mark all as read
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
        {me.loading && !me.data ? (
          <div className="skeleton m-5 h-40" />
        ) : conversationId ? (
          <Thread
            conversationId={conversationId}
            bus={bus}
            accept={accept}
            maxMb={settings.data?.attachmentMaxMb ?? 10}
            emptyText="No messages yet. Write to the administration here."
            endpoints={{
              list: (before) => `/api/staff/messages${before ? `?before=${before}` : ""}`,
              send: "/api/staff/messages",
              upload: "/api/staff/messages/attachments",
              read: (upTo) => api.post("/api/staff/messages/read", { upTo }).then(() => notes.reload()),
              attachment: (id) => `/api/staff/attachments/${id}`,
            }}
          />
        ) : (
          <p className="flex flex-1 items-center justify-center p-8 text-center text-sm text-ink-soft">
            The administration has not opened your conversation yet. You will see their first message here.
          </p>
        )}
      </section>
    </div>
  );
}
