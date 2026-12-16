import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CircleAlert,
  ClipboardList,
  Copy,
  MessageCircleQuestion,
  Plus,
  MessageSquare,
  RefreshCw,
  Users,
  Video,
} from "lucide-react";
import { Link } from "react-router";
import { Paged } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Recording } from "./recordings";
import { db } from "@/lib/supabase";
import {
  listZoomData,
  pullZoom,
  retryZoom,
  startZoom,
  type ZoomAttendee,
  type ZoomComment,
  type ZoomTarget,
} from "./api";
import { RecordingPanel } from "./RecordingPanel";
import {
  countRegistrations,
  MeetingRegistrations,
  registrationsByEmail,
} from "@/meetings/MeetingRegistrations";

const time = (s: string | null) =>
  s
    ? new Date(s).toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
const when = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

/**
 * The Zoom side of a meeting / calendar event: its Zoom meeting (join / start links, or the error with a retry),
 * then — once it has ended — who attended, the Q&A and the chat. Pulled in automatically 5 minutes after
 * the end (and again after 4 hours for the recording's chat); "Fetch now" pulls straight away.
 */
export function ZoomPanel(props: {
  target: ZoomTarget;
  zoomId: string | null;
  joinUrl: string | null;
  startUrl: string | null;
  password: string | null;
  error: string | null;
  pulledAt: string | null;
  accountName?: string;
  /** for Copy invite: the meeting's name, day (YYYY-MM-DD) and start time (HH:MM, India time) */
  topic?: string;
  day?: string | null;
  time?: string | null;
  endTime?: string | null;
  /** a recurring meeting: its weekdays (0 = Sun) and end date */
  series?: { days: number[]; until: string | null } | null;
  /** Zoom's registration form (when it needs registration) */
  registrationUrl?: string | null;
  /** the meeting is done / over: no Join or Copy invite */
  ended?: boolean;
  /** a meeting imported from a Zoom recording: its share-link key (<meeting-id>-<yyyymmdd>-<hhmm>) */
  watchKey?: string;
  /** the meeting's own short link (Create short link): used instead of <app>/join/<id> */
  shortLink?: string | null;
  /** a meeting with Zoom registration ("Needs registration"): a Registrations tab first */
  registrations?: boolean;
  onChanged?: () => void;
}) {
  // just saved: the Zoom meeting is made on the server in a few seconds; look for it every 3 seconds (up to a minute)
  const [fresh, setFresh] = useState<
    Partial<{
      zoomId: string | null;
      joinUrl: string | null;
      startUrl: string | null;
      password: string | null;
      error: string | null;
    }>
  >({});
  const waiting =
    !(fresh.zoomId ?? props.zoomId) && !(fresh.error ?? props.error);
  const { kind: tk, id: tid } = props.target;
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const t = window.setInterval(async () => {
      if (++n > 20) return window.clearInterval(t);
      const { data } =
        tk === "meeting"
          ? await db()
              .from("meetings")
              .select(
                "zoom_meeting_id, link, zoom_start_url, zoom_password, zoom_error",
              )
              .eq("id", tid)
              .maybeSingle()
          : await db()
              .from("events")
              .select(
                "zoom_webinar_id, meeting_link, zoom_start_url, zoom_password, zoom_error",
              )
              .eq("id", tid)
              .maybeSingle();
      const r = (data ?? {}) as Record<string, string | null>;
      const zid = r.zoom_meeting_id ?? r.zoom_webinar_id ?? null;
      if (zid || r.zoom_error) {
        setFresh({
          zoomId: zid,
          joinUrl: r.link ?? r.meeting_link ?? null,
          startUrl: r.zoom_start_url,
          password: r.zoom_password,
          error: r.zoom_error,
        });
        window.clearInterval(t);
      }
    }, 3000);
    return () => window.clearInterval(t);
  }, [waiting, tk, tid]);
  return (
    <ZoomPanelInner
      {...props}
      zoomId={fresh.zoomId ?? props.zoomId}
      joinUrl={fresh.joinUrl ?? props.joinUrl}
      startUrl={fresh.startUrl ?? props.startUrl}
      password={fresh.password ?? props.password}
      error={fresh.error ?? props.error}
    />
  );
}

function ZoomPanelInner({
  target,
  zoomId,
  joinUrl,
  startUrl,
  password,
  error,
  pulledAt,
  accountName,
  topic,
  day: inviteDay,
  time: inviteTime,
  endTime,
  series,
  registrationUrl,
  ended,
  watchKey,
  shortLink,
  registrations,
  onChanged,
}: {
  target: ZoomTarget;
  zoomId: string | null;
  joinUrl: string | null;
  startUrl: string | null;
  password: string | null;
  error: string | null;
  pulledAt: string | null;
  accountName?: string;
  topic?: string;
  day?: string | null;
  time?: string | null;
  endTime?: string | null;
  series?: { days: number[]; until: string | null } | null;
  registrationUrl?: string | null;
  ended?: boolean;
  watchKey?: string;
  /** the meeting's own short link (Create short link): used instead of <app>/join/<id> */
  shortLink?: string | null;
  /** a meeting with Zoom registration ("Needs registration"): a Registrations tab first */
  registrations?: boolean;
  onChanged?: () => void;
}) {
  // the short link: <app>/join/<meeting-id> opens the meeting (for a recurring one, the session that's on or the next),
  // or Zoom's registration form; not for a meeting imported from a recording (no Zoom meeting of its own here)
  const commonUrl =
    shortLink ||
    (zoomId && target.kind === "meeting" && !watchKey
      ? zoomJoinLink(zoomId)
      : null);
  const [data, setData] = useState<{
    attendees: ZoomAttendee[];
    comments: ZoomComment[];
  } | null>(null);
  const regsOn = !!registrations && target.kind === "meeting";
  const [tab, setTab] = useState(
    regsOn && !ended ? "Registrations" : "Attendees",
  );
  const [regCount, setRegCount] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (regsOn) void countRegistrations(target.id).then(setRegCount);
  }, [regsOn, target.id]);
  // the Attendees tab: each attendee's phone and answers from their registration (matched by email)
  const [regInfo, setRegInfo] = useState<Awaited<
    ReturnType<typeof registrationsByEmail>
  > | null>(null);
  useEffect(() => {
    if (regsOn) void registrationsByEmail(target.id).then(setRegInfo);
  }, [regsOn, target.id, regCount]);
  const regsTab = regsOn
    ? {
        count: regCount,
        render: () => (
          <MeetingRegistrations meetingId={target.id} onCount={setRegCount} />
        ),
      }
    : undefined;
  const [busy, setBusy] = useState<"pull" | "retry" | "join" | null>(null);
  const [hostKey, setHostKey] = useState<string | null>(null);
  // Add recording (top row): opens the Recording tab's add form
  const [addRec, setAddRec] = useState(0);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [recKey, setRecKey] = useState(0);
  const [recRows, setRecRows] = useState<Recording[] | null>(null);

  const { kind, id } = target;
  const load = useCallback(() => {
    listZoomData({ kind, id }).then(setData, (e: Error) =>
      setMsg({ error: e.message }),
    );
  }, [kind, id]);
  useEffect(load, [load]);

  // what Zoom sent for one recording's session (held twice = 2 sessions); kept for the meeting as a whole (older
  // fetches) = shown in every recording's section
  const bySession = <T extends { zoom_session?: string | null }>(
    rows: T[],
    r?: Recording,
  ) =>
    !r?.zoom_uuid || !rows.some((x) => x.zoom_session)
      ? rows
      : rows.filter((x) => x.zoom_session === r.zoom_uuid);
  const sessionData = (r?: Recording) =>
    data
      ? {
          attendees: bySession(data.attendees, r),
          qa: bySession(qa, r),
          chat: bySession(chat, r),
        }
      : null;
  // the meeting's tabs: Attendees, Q&A, Chat (in each recording's section: that session's)
  const meetingTab = (t: "Attendees" | "Q&A" | "Chat", r?: Recording) => {
    const d = sessionData(r);
    return !d ? (
      <div className="muted small">Loading…</div>
    ) : t === "Attendees" ? (
      d.attendees.length ? (
        <Paged rows={d.attendees}>
          {(paged) => (
            <table className="table table-compact zp-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {(regInfo?.questions ?? []).map((q) => (
                    <th key={q}>{q}</th>
                  ))}
                  <th>Joined</th>
                  <th>Left</th>
                  <th style={{ textAlign: "right" }}>Minutes</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((a) => {
                  const reg = a.email
                    ? regInfo?.byEmail.get(a.email.trim().toLowerCase())
                    : undefined;
                  const contact = [a.email, reg?.phone]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <tr key={a.id}>
                      <td>
                        {a.lead_id ? (
                          <Link to={`/leads/${a.lead_id}`}>
                            {a.name || a.email}
                          </Link>
                        ) : (
                          a.name || a.email || "—"
                        )}
                        {contact && (
                          <div className="muted small">{contact}</div>
                        )}
                      </td>
                      {(regInfo?.questions ?? []).map((q) => (
                        <td key={q} className="small">
                          {String(
                            reg?.answers.find(
                              (x) => (x.title ?? "").trim() === q,
                            )?.value ?? "",
                          ).trim() || "—"}
                        </td>
                      ))}
                      <td className="nowrap">{time(a.join_time)}</td>
                      <td className="nowrap">{time(a.leave_time)}</td>
                      <td style={{ textAlign: "right" }}>
                        {a.minutes}
                        {a.sessions > 1 && (
                          <div className="muted small">{a.sessions} joins</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Paged>
      ) : (
        <div className="muted small">No attendance yet.</div>
      )
    ) : (
      <Comments
        list={t === "Q&A" ? d.qa : d.chat}
        empty={
          t === "Q&A"
            ? "No questions."
            : "No chat yet. Chat comes from the cloud recording."
        }
      />
    );
  };

  async function pull() {
    setBusy("pull");
    setMsg({});
    try {
      const r = await pullZoom(target);
      setMsg({
        ok: `${r.attendees} attended · ${r.questions} questions · ${r.chat_found ? `${r.chat} chat messages` : "no chat yet (needs the cloud recording)"}${r.recording ? " · recording found" : ""}${r.notes.length ? ` · ${r.notes.join(" · ")}` : ""}`,
      });
      load();
      setRecKey((k) => k + 1);
      onChanged?.();
    } catch (e) {
      setMsg({ error: (e as Error).message });
    }
    setBusy(null);
  }
  // Join = as the host: a fresh start link (the window opens first, so the browser doesn't block it); no start link → the join link
  async function join() {
    const w = window.open("about:blank", "_blank");
    setBusy("join");
    setMsg({});
    try {
      const r = await startZoom(target);
      setHostKey(r.host_key);
      const url = r.start_url || startUrl || r.join_url || joinUrl;
      if (url && w) w.location.href = url;
      else w?.close();
      if (!r.start_url)
        setMsg({
          error: `Couldn’t start as the host${r.error ? ` (${r.error})` : ""} — opened the join link${r.host_key ? "; claim host with the host key below" : ""}.`,
        });
    } catch (e) {
      if (w && (startUrl || joinUrl)) w.location.href = (startUrl || joinUrl)!;
      else w?.close();
      setMsg({ error: (e as Error).message });
    }
    setBusy(null);
  }
  async function retry() {
    setBusy("retry");
    setMsg({});
    try {
      await retryZoom(target);
      setMsg({ ok: "Zoom meeting created." });
      onChanged?.();
    } catch (e) {
      setMsg({ error: (e as Error).message });
    }
    setBusy(null);
  }

  // Refresh: attendance, Q&A, chat and the recording from Zoom again (beside Add recording; above the other tabs)
  const refreshBtn = (
    <button
      type="button"
      className="btn btn-outline btn-sm"
      disabled={!!busy}
      onClick={() => void pull()}
    >
      <RefreshCw size={14} /> {busy === "pull" ? "Refreshing…" : "Refresh"}
    </button>
  );
  const qa = data?.comments.filter((c) => c.kind === "qa") ?? [];
  const chat = data?.comments.filter((c) => c.kind === "chat") ?? [];
  // Copy invite (the invitation as Zoom words it)
  const [copied, setCopied] = useState<"" | "invite" | "link">("");
  const copy = (what: "invite" | "link", text: string) =>
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(what);
      window.setTimeout(() => setCopied(""), 1500);
    });
  const invite = () =>
    zoomInviteText({
      kind: target.kind,
      accountName,
      topic,
      day: inviteDay,
      time: inviteTime,
      endTime,
      series,
      registrationUrl,
      link: commonUrl ?? registrationUrl ?? joinUrl,
      zoomId,
      password,
    });

  return (
    <div className="zp">
      <div className="zp-head">
        <Video size={16} />
        {zoomId ? (
          <span>
            Zoom {target.kind === "event" ? "" : "meeting "}
            <b>{zoomId.replace(/(\d{3})(\d{4})(\d+)/, "$1 $2 $3")}</b>
            {password ? (
              <span className="muted"> · passcode {password}</span>
            ) : null}
            {hostKey ? (
              <span className="muted"> · host key {hostKey}</span>
            ) : null}
            {accountName ? (
              <span className="muted"> · {accountName}</span>
            ) : null}
          </span>
        ) : error ? (
          <span>Zoom meeting not created</span>
        ) : (
          <span className="muted">Creating the Zoom meeting…</span>
        )}
        <div className="zp-actions">
          {!ended &&
            zoomId &&
            (joinUrl?.startsWith("http") || startUrl?.startsWith("http")) && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={!!busy}
                title="Opens Zoom as the host"
                onClick={() => void join()}
              >
                {busy === "join" ? "Opening…" : "Join"}
              </button>
            )}
          {!ended && joinUrl?.startsWith("http") && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              title="Copy the invitation: topic, time, link, meeting ID and passcode"
              onClick={() => copy("invite", invite())}
            >
              {copied === "invite" ? <Check size={14} /> : <Copy size={14} />}{" "}
              {copied === "invite" ? "Copied" : "Copy invite"}
            </button>
          )}
          {!zoomId && error && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!!busy}
              onClick={() => void retry()}
            >
              <RefreshCw size={14} />{" "}
              {busy === "retry" ? "Trying…" : "Try again"}
            </button>
          )}
        </div>
      </div>
      {error && (
        <div className="int-err">
          <CircleAlert size={14} /> {error}
        </div>
      )}
      {commonUrl && !ended && (
        <div className="zp-common">
          <span className="muted small">
            {series
              ? `Common link (every session${registrationUrl ? ", with registration" : ""}):`
              : `Short link${registrationUrl ? " (with registration)" : ""}:`}
          </span>
          <code>{commonUrl}</code>
          <button
            type="button"
            className="link-btn small"
            onClick={() => copy("link", commonUrl)}
          >
            {copied === "link" ? <Check size={13} /> : <Copy size={13} />}{" "}
            {copied === "link" ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
      {msg.error && <div className="alert alert-error small">{msg.error}</div>}
      {msg.ok && <div className="alert alert-info small">{msg.ok}</div>}

      {zoomId && (
        <>
          {/* 1. Refresh + Add recording, 2. when it was fetched, 3. the tabs */}
          {/* Refresh once the details were fetched (after it ended); Add recording once it ended */}
          {ended && (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {(pulledAt || watchKey) && refreshBtn}
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setAddRec((n) => n + 1)}
              >
                <Plus size={14} /> Add recording
              </button>
            </div>
          )}
          <div className="muted small">
            {pulledAt
              ? `Last fetched ${when(pulledAt)}.`
              : "Attendance and Q&A come in 5 minutes after it ends (tried again every 5 minutes if Zoom isn’t ready); chat after 4 hours."}
          </div>
          {/* each recording: its player on top, then all the tabs (two recordings → this section twice) */}
          <RecordingPanel
            key={recKey}
            target={target}
            onRows={setRecRows}
            addSignal={addRec}
            toolbar={false}
            meetingTabs={{
              first: watchKey
                ? "AI Summary"
                : regsOn && !ended
                  ? "Registrations"
                  : "Attendees",
              registrations: regsTab,
              counts: (r) => {
                const d = sessionData(r);
                return {
                  Attendees: d?.attendees.length,
                  "Q&A": d?.qa.length,
                  Chat: d?.chat.length,
                };
              },
              render: meetingTab,
            }}
            shareUrl={
              zoomId
                ? `${window.location.origin}${import.meta.env.BASE_URL}zoom/${watchKey ?? `${zoomId}${series && inviteDay ? `-${inviteDay.slice(0, 10).replace(/-/g, "")}` : ""}`}`
                : undefined
            }
          />
          {/* no recording (yet): just the meeting's own tabs */}
          {recRows && !recRows.length && (
            <>
              <div className="tabs zp-tabs" role="tablist">
                {(
                  [
                    ...(regsOn
                      ? ([["Registrations", ClipboardList, regCount]] as const)
                      : []),
                    ["Attendees", Users, data?.attendees.length],
                    [
                      "Q&A",
                      MessageCircleQuestion,
                      data ? qa.length : undefined,
                    ],
                    ["Chat", MessageSquare, data ? chat.length : undefined],
                  ] as const
                ).map(([t, Icon, n]) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    className={cn("tab", tab === t && "is-active")}
                    onClick={() => setTab(t)}
                  >
                    <Icon size={14} />
                    {t}
                    {n ? <span className="tab-count">{n}</span> : null}
                  </button>
                ))}
              </div>
              {tab === "Registrations" && regsTab
                ? regsTab.render()
                : meetingTab(
                    tab === "Q&A" || tab === "Chat" ? tab : "Attendees",
                  )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function Comments({ list, empty }: { list: ZoomComment[]; empty: string }) {
  if (!list.length) return <div className="muted small">{empty}</div>;
  return (
    <ul className="zp-comments">
      {list.map((c) => (
        <li key={c.id}>
          <div className="zp-who">
            {c.lead_id ? (
              <Link to={`/leads/${c.lead_id}`}>
                {c.name || c.email || "Someone"}
              </Link>
            ) : (
              <b>{c.name || c.email || "Someone"}</b>
            )}
            {c.said_at && (
              <span className="muted small"> · {time(c.said_at)}</span>
            )}
          </div>
          <div className="zp-body">{c.body}</div>
          {c.answer && <div className="zp-answer">↳ {c.answer}</div>}
        </li>
      ))}
    </ul>
  );
}

/** a Zoom meeting's short link: <app>/join/<meeting-id> (opens the meeting, or Zoom's registration form when it needs one) */
export const zoomJoinLink = (zoomId: string) =>
  `${window.location.origin}${import.meta.env.BASE_URL}join/${zoomId}`;

/** the invitation as Zoom words it (Copy invite; Save & copy invite) */
export function zoomInviteText(p: {
  kind: "meeting" | "event";
  accountName?: string;
  topic?: string;
  day?: string | null;
  time?: string | null;
  endTime?: string | null;
  series?: { days: number[]; until: string | null } | null;
  registrationUrl?: string | null;
  link: string | null;
  zoomId: string | null;
  password: string | null;
}) {
  const {
    kind,
    accountName,
    topic,
    day: inviteDay,
    time: inviteTime,
    endTime,
    series,
    registrationUrl,
    link,
    zoomId,
    password,
  } = p;
  const when =
    inviteDay &&
    `${new Date(
      `${inviteDay.slice(0, 10)}T${(inviteTime ?? "00:00").slice(0, 5)}:00+05:30`,
    ).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      ...(inviteTime ? { hour: "numeric", minute: "2-digit" } : {}),
    })}${inviteTime ? " India" : ""}`;
  const t12 = (t: string) =>
    new Date(`2000-01-01T${t.slice(0, 5)}:00`).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  const DAYS = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  // a recurring meeting: "Every Saturday, 11:00 am – 11:30 am India, from 6 Dec 2026 until 28 Mar 2027"
  const repeat =
    series && series.days.length
      ? `Every ${series.days.map((d) => DAYS[d]).join(", ")}${inviteTime ? `, ${t12(inviteTime)}${endTime ? ` – ${t12(endTime)}` : ""} India` : ""}${
          inviteDay
            ? `, from ${new Date(`${inviteDay.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
            : ""
        }${series.until ? ` until ${new Date(`${series.until}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}`
      : "";
  return [
    `${accountName || "You are"} ${accountName ? "is inviting you" : "invited"} to a scheduled Zoom ${kind === "event" ? "webinar" : "meeting"}.`,
    "",
    topic ? `Topic: ${topic}` : "",
    repeat ? `Time: ${repeat}` : when ? `Time: ${when}` : "",
    "",
    registrationUrl
      ? "Register and join"
      : `Join Zoom ${kind === "event" ? "Webinar" : "Meeting"}`,
    link ?? "",
    "",
    zoomId
      ? `Meeting ID: ${zoomId.replace(/(\d{3})(\d{4})(\d+)/, "$1 $2 $3")}`
      : "",
    password ? `Passcode: ${password}` : "",
  ]
    .filter((x, i, all) => x !== "" || (all[i - 1] !== "" && i > 0))
    .join("\n")
    .trim();
}
