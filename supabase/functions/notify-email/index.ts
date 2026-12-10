// Swapfume — every email and iPhone push about activity, sent by the server (Supabase Edge Function).
//
// Called by a Supabase Database Webhook each time a row is added to public.notifications, so an
// email no longer depends on the other member's browser staying open (see PROJECT_NOTES.md →
// "Server-sent emails" for the one-time setup).
//
//   * Swap proposals, gifts and gift requests: one email right away ("Maria is asking for your
//     Gypsy Water sample"), if the member keeps "Email me about proposals and gifts" on.
//   * Everything else (messages, comments, swap updates…): one "New on Swapfume" email with
//     everything unseen, at most every 30 minutes, if they keep "Email me about activity" on.
//   * iPhone pushes (migration 036): every new notice except likes, right away, to each phone the
//     member allowed notifications on, unless they turned pushes off under Me. Tapping one opens
//     the right page in the app. Phones Apple says are gone are forgotten.
//   * Likes are never emailed or pushed. Nothing is emailed twice: claim_instant_email() and
//     claim_activity_digest() (migration 035) mark what was sent, and the older swap-email /
//     activity-email functions respect the same marks.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY  (the same one swap-email uses)
//   WEBHOOK_SECRET  (any long random text; the webhook sends it in the "x-webhook-secret" header)
//   For iPhone pushes (optional; without them only emails go out):
//   APNS_KEY_ID      the 10-character Key ID of your Apple push key (.p8)
//   APNS_TEAM_ID     your 10-character Apple Team ID
//   APNS_PRIVATE_KEY the whole text of the .p8 file, including the BEGIN/END lines
//   APNS_BUNDLE_ID   com.octopupstudio.swapfume
//   APNS_SANDBOX     "true" only while testing a build run from Xcode; leave unset for the App Store app
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
// Deploy with "Verify JWT" (Enforce JWT verification) turned OFF: the webhook signs with the secret instead.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SITE = "https://swapfume.com/";
const INSTANT = ["swap_proposal", "gift", "gift_request", "gift_request_accepted"];
const SIZE: Record<string, string> = { sample: "Sample", decant: "Decant", full: "Full bottle" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

type Item = { from_user_id: string; size: string; volume_ml: number | null; quantity: number | null; perfume: { brand: string; name: string } | null };
type N = { id: number; user_id: string; actor_id?: string | null; kind: string; detail: string; post_id: number | null; swap_id: number | null; thread_id: number | null; event_id: number | null; circle_id: number | null; request_id: number | null; perfume_id?: number | null; perfume?: { brand: string; name: string } | null; created_at: string; actor: { display_name: string } | null };

const itemText = (size: string, ml: number | null, qty: number | null) =>
  [(qty ?? 1) > 1 ? `${qty} × ${SIZE[size] ?? size}` : SIZE[size] ?? size, ml ? `${+ml} ml` : ""].filter(Boolean).join(" · ");
const list = (items: Item[]) => items.map((i) =>
  `<li style="margin:0 0 8px"><b>${esc(i.perfume?.name)}</b> <span style="color:#7A6A63">${esc(i.perfume?.brand)} · ${esc(itemText(i.size, i.volume_ml, i.quantity))}</span></li>`).join("");
const box = (label: string, its: Item[]) => its.length
  ? `<p style="margin:0 0 6px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#A0782C">${label}</p><ul style="margin:0 0 14px;padding-left:18px">${list(its)}</ul>` : "";
const quote = (m: string | null | undefined) => m
  ? `<p style="margin:0 0 14px;padding:12px 14px;background:#F5E6E6;border-radius:12px;font-style:italic">“${esc(String(m).slice(0, 400))}”</p>` : "";

function page(o: { title: string; body: string; link: string; button: string; why: string; safety?: boolean }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#FAF6F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF6F1;padding:32px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:18px;border:1px solid #E7DCD2;">
<tr><td align="center" style="padding:32px 32px 8px;">
<img src="${SITE}icons/icon-192.png" width="56" height="56" alt="Swapfume" style="display:block;border:0;border-radius:14px;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#2A211E;margin-top:12px;">Swapfume</div>
<div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:15px;color:#8C3B4A;margin-top:2px;">Sharing is caring</div></td></tr>
<tr><td style="padding:16px 36px 4px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#2A211E;">
<h1 style="font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:24px;margin:0 0 12px;">${esc(o.title)}</h1>${o.body}</td></tr>
<tr><td align="center" style="padding:14px 36px ${o.safety ? 8 : 28}px;">
<a href="${o.link}" style="display:inline-block;background:#8C3B4A;color:#FFFFFF;text-decoration:none;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;padding:14px 28px;border-radius:999px;">${esc(o.button)}</a></td></tr>
${o.safety ? `<tr><td style="padding:12px 36px 28px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#7A6A63;">
<p style="margin:0">Swapfume never involves money. Never send payment or share your address outside Swapfume — addresses are shared in the app only after you both agree.</p></td></tr>` : ""}
</table>
<p style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;color:#9A8A83;margin:16px 0 0;">${o.why}<br>Don't want these? Turn them off under <a href="${SITE}#/me" style="color:#8C3B4A;">Me</a> · <a href="mailto:hello@swapfume.com" style="color:#8C3B4A;">hello@swapfume.com</a></p>
</td></tr></table></body></html>`;
}

// Wording and link for each kind in the "New on Swapfume" digest (kept in step with js/app.js → NOTIF_TEXT).
function info(n: N): [string, string] {
  const who = `<b>${esc(n.actor?.display_name || "A member")}</b>`;
  const q = n.detail ? ` <span style="color:#7A6A63">“${esc(n.detail.slice(0, 90))}”</span>` : "";
  const T: Record<string, [string, string]> = {
    swap_proposal: [`${who} would like to swap with you`, `#/swap/${n.swap_id}`],
    gift: [`${who} wants to give you a gift 🎁`, `#/swap/${n.swap_id}`],
    gift_request: [`${who} is asking for ${esc(n.detail || "one of your perfumes")} as a gift 🎁`, "#/swaps"],
    gift_request_accepted: [`${who} said yes to your gift request 💐`, `#/swap/${n.swap_id}`],
    message: [`${who} sent you a message${q}`, n.thread_id ? `#/chat/${n.thread_id}` : "#/messages"],
    comment: [`${who} commented on your post${q}`, `#/post/${n.post_id}`],
    also_commented: [`${who} also commented on a post you joined${q}`, `#/post/${n.post_id}`],
    friend_request: [`${who} sent you a friend request`, "#/friends"],
    friend_accept: [`${who} accepted your friend request`, "#/friends"],
    swap_accepted: [`${who} accepted your swap 🎉`, `#/swap/${n.swap_id}`],
    swap_declined: [`${who} declined your swap`, `#/swap/${n.swap_id}`],
    swap_cancelled: [`${who} cancelled a swap`, `#/swap/${n.swap_id}`],
    swap_shipped: [`${who} shipped their side of your swap 📦`, `#/swap/${n.swap_id}`],
    swap_received: [`${who} received your package`, `#/swap/${n.swap_id}`],
    swap_completed: [`Your swap with ${who} is complete — leave a review?`, `#/swap/${n.swap_id}`],
    review: [`${who} left you a review${q}`, `#/me`],
    meetup_join: [`${who} is coming to your meetup`, `#/meetup/${n.event_id}`],
    meetup_comment: [`${who} commented on a meetup${q}`, `#/meetup/${n.event_id}`],
    meetup_cancelled: [`${who} cancelled a meetup you joined${q}`, `#/meetup/${n.event_id}`],
    circle_join: [`${who} joined your pass-around or giveaway${q}`, `#/circle/${n.circle_id}`],
    circle_started: [`${who} started the pass-around. You're on the route!${q}`, `#/circle/${n.circle_id}`],
    circle_turn: [`${who} sent the pass-around bottle on to you 📦${q}`, `#/circle/${n.circle_id}`],
    circle_moved: [`${who} received your pass-around bottle${q}`, `#/circle/${n.circle_id}`],
    circle_won: [`${who} drew you as a winner of their giveaway! 🎁${q}`, `#/circle/${n.circle_id}`],
    circle_cancelled: [`${who} cancelled a pass-around or giveaway you joined${q}`, `#/circle/${n.circle_id}`],
    invite_joined: [`${who} joined Swapfume with your invite! You're now friends 💐`, `#/u/${n.actor_id}`],
    reply: [`${who} replied to your comment${q}`, `#/post/${n.post_id}`],
    mention: [`${who} mentioned you${q}`, `#/post/${n.post_id}`],
    claim_opened: [`${who} opened a claim on a swap (a package problem)`, `#/swap/${n.swap_id}`],
    claim_resolved: [`${who} closed a claim on your swap${q}`, `#/swap/${n.swap_id}`],
    wish_listed: [`${who} listed ${esc(n.perfume ? `${n.perfume.brand} ${n.perfume.name}` : "a perfume")} from your wishlist 💝${q}`, `#/perfume/${n.perfume_id}`],
  };
  return T[n.kind] ?? [`${who} did something on Swapfume`, "#/notifications"];
}
function line(n: N) {
  const [text, link] = info(n);
  return `<li style="margin:0 0 12px"><a href="${SITE}${link}" style="color:#2A211E;text-decoration:none">${text}</a></li>`;
}
const plain = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// ---------- iPhone pushes (Apple Push Notification service) ----------
let apnsJwt: { token: string; at: number } | null = null;
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let bin = ""; bytes.forEach((x) => (bin += String.fromCharCode(x)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function apnsToken(keyId: string, teamId: string, pem: string) {
  if (apnsJwt && Date.now() - apnsJwt.at < 45 * 60 * 1000) return apnsJwt.token;   // Apple wants a new one at least hourly
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: keyId })), body = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`));
  apnsJwt = { token: `${head}.${body}.${b64url(sig)}`, at: Date.now() };
  return apnsJwt.token;
}
// deno-lint-ignore no-explicit-any
async function sendPushes(db: any, n: N) {
  const keyId = Deno.env.get("APNS_KEY_ID"), teamId = Deno.env.get("APNS_TEAM_ID"), pem = Deno.env.get("APNS_PRIVATE_KEY");
  const topic = Deno.env.get("APNS_BUNDLE_ID") || "com.octopupstudio.swapfume";
  if (!keyId || !teamId || !pem) return "push not set up";
  const { data: prof } = await db.from("profiles").select("push_enabled, is_banned").eq("id", n.user_id).maybeSingle();
  if (!prof || prof.push_enabled === false || prof.is_banned) return "pushes off";
  const { data: tokens } = await db.from("push_tokens").select("token").eq("user_id", n.user_id);
  if (!tokens?.length) return "no phones";
  const [text, link] = info(n);
  const quoteText = n.detail && !["gift_request", "gift_request_accepted", "review"].includes(n.kind) ? `\n“${n.detail.slice(0, 120)}”` : "";
  const payload = JSON.stringify({ aps: { alert: { title: "Swapfume", body: plain(text) + quoteText }, sound: "default", "thread-id": n.kind }, link });
  const host = Deno.env.get("APNS_SANDBOX") === "true" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  const jwt = await apnsToken(keyId, teamId, pem);
  let sent = 0;
  for (const { token } of tokens) {
    const res = await fetch(`${host}/3/device/${token}`, {
      method: "POST",
      headers: { authorization: `bearer ${jwt}`, "apns-topic": topic, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" },
      body: payload,
    });
    if (res.ok) { sent++; continue; }
    const why = (await res.text()).slice(0, 200);
    console.error("APNs", res.status, why);
    if (res.status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(why)) await db.from("push_tokens").delete().eq("token", token);
  }
  return `pushed to ${sent} of ${tokens.length}`;
}

const SEL = "id, user_id, kind, actor_id, perfume_id, perfume:perfumes(brand, name), detail, post_id, swap_id, thread_id, event_id, circle_id, request_id, created_at, actor:profiles!notifications_actor_id_fkey(display_name)";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const secret = Deno.env.get("WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-webhook-secret") !== secret) return json(401, { error: "Not allowed." });
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return json(503, { error: "RESEND_API_KEY is not set." });

  let id = 0;
  try { const p = await req.json(); if (p?.table === "notifications" && p?.type === "INSERT") id = Number(p.record?.id); } catch { /* ignored below */ }
  if (!Number.isInteger(id) || id <= 0) return json(200, { skipped: "not a new notification" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // Read it fresh: it may have been seen, replaced or removed since the webhook fired.
  const { data: n } = await db.from("notifications").select(SEL).eq("id", id).maybeSingle();
  if (!n || n.kind === "like") return json(200, { skipped: "gone or a like" });
  const note = n as unknown as N;

  const send = async (to: string, subject: string, html: string) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Swapfume <hello@swapfume.com>", to: [to], subject, html, reply_to: "hello@swapfume.com" }),
    });
    if (!res.ok) throw new Error(`Resend: ${res.status} ${(await res.text()).slice(0, 300)}`);
  };
  const emailOf = async (uid: string) => (await db.auth.admin.getUserById(uid)).data?.user?.email;

  // Pushes first (fast, and independent of emails); a push problem never stops the email.
  let pushed = "";
  try { pushed = await sendPushes(db, note); } catch (e) { console.error("push", e); pushed = "push failed"; }

  try {
    if (INSTANT.includes(note.kind)) {
      const { data: to } = await db.rpc("claim_instant_email", { p_id: id });
      if (!to) return json(200, { pushed, skipped: "email already sent, seen, or emails off" });
      const email = await emailOf(to as string);
      if (!email) return json(200, { skipped: "no email address" });
      const name = note.actor?.display_name || "A Swapfume member";

      if (note.kind === "gift_request") {
        const { data: r } = await db.from("gift_requests").select("size, volume_ml, quantity, message, method, perfume:perfumes(brand, name)").eq("id", note.request_id).maybeSingle();
        if (!r) return json(200, { skipped: "request gone" });
        const p = r.perfume as unknown as { brand: string; name: string } | null;
        const what = `${p?.name ?? "a perfume"}`;
        const body = `<p style="margin:0 0 14px"><b>${esc(name)}</b> is asking if you'd give them this as a gift. Nothing is offered in return — it's up to you.</p>`
          + `<ul style="margin:0 0 14px;padding-left:18px"><li><b>${esc(p?.name)}</b> <span style="color:#7A6A63">${esc(p?.brand)} · ${esc(itemText(r.size, r.volume_ml, r.quantity))}</span></li></ul>`
          + (r.method === "meetup" ? `<p style="margin:0 0 14px;color:#7A6A63">They'd like to <b>meet in person</b> — no addresses are shared.</p>` : "")
          + quote(r.message)
          + `<p style="margin:0 0 14px;color:#7A6A63">If you say no, they aren't told — their request just shows “Not this time”.</p>`;
        await send(email, `${name} is asking for your ${what} 🎁`, page({ title: "A gift request", body, link: `${SITE}#/swaps`, button: "See the request", why: "You get this email because a member asked you for a gift on Swapfume.", safety: true }));
      } else if (note.kind === "gift_request_accepted") {
        const p = note.detail || "your request";
        const body = `<p style="margin:0 0 14px">Good news! <b>${esc(name)}</b> said yes to your request for <b>${esc(p)}</b> 💐</p>`
          + `<p style="margin:0 0 14px;color:#7A6A63">They'll ship it (or you'll plan where to meet). Say thank you, and confirm in Swapfume when it arrives.</p>`;
        await send(email, `${name} is giving you ${p} 💐`, page({ title: "Your gift request was accepted", body, link: `${SITE}#/swap/${note.swap_id}`, button: "Open the gift", why: "You get this email because you asked for a gift on Swapfume.", safety: true }));
      } else {
        const [{ data: swap }, { data: items }] = await Promise.all([
          db.from("swaps").select("id, proposer_id, is_gift, method, message").eq("id", note.swap_id).maybeSingle(),
          db.from("swap_items").select("from_user_id, size, volume_ml, quantity, perfume:perfumes(brand, name)").eq("swap_id", note.swap_id),
        ]);
        if (!swap) return json(200, { skipped: "swap gone" });
        const all = (items ?? []) as unknown as Item[];
        const give = all.filter((i) => i.from_user_id === swap.proposer_id), get = all.filter((i) => i.from_user_id !== swap.proposer_id);
        const meet = swap.method === "meetup" ? `<p style="margin:0 0 14px;color:#7A6A63">${esc(name)} suggests <b>meeting in person</b> — no addresses are shared.</p>` : "";
        const why = "You get this email because a member sent you a proposal on Swapfume.";
        if (swap.is_gift) {
          const body = `<p style="margin:0 0 14px"><b>${esc(name)}</b> would like to give you something from their collection — nothing asked in return.</p>` + box("Their gift to you", give) + meet + quote(swap.message);
          await send(email, `${name} wants to give you a gift 💐`, page({ title: "You've been offered a gift!", body, link: `${SITE}#/swap/${swap.id}`, button: "See the gift", why, safety: true }));
        } else {
          const body = `<p style="margin:0 0 14px"><b>${esc(name)}</b> would like to swap with you on Swapfume.</p>` + box("You'd receive", give) + box("You'd give", get) + meet + quote(swap.message);
          await send(email, `${name} would like to swap with you 💐`, page({ title: "You have a new swap proposal", body, link: `${SITE}#/swap/${swap.id}`, button: "See the proposal", why, safety: true }));
        }
      }
      return json(200, { pushed, sent: note.kind });
    }

    // Everything else: the "New on Swapfume" digest.
    const { data: ok } = await db.rpc("claim_activity_digest", { p_user: note.user_id });
    if (!ok) return json(200, { pushed, skipped: "email sent recently, seen, or emails off" });
    const email = await emailOf(note.user_id);
    if (!email) return json(200, { skipped: "no email address" });
    const { data: rows } = await db.from("notifications").select(SEL).eq("user_id", note.user_id).is("read_at", null)
      .not("kind", "in", `(like,${INSTANT.join(",")})`).order("created_at", { ascending: false }).limit(30);
    const its = (rows ?? []) as unknown as N[];
    if (!its.length) return json(200, { skipped: "nothing unseen" });
    const first = its[0];
    const subject = its.length === 1
      ? `${first.actor?.display_name || "A member"} ${first.kind === "message" ? "sent you a message" : "has news for you"} on Swapfume`
      : `You have ${its.length} new things on Swapfume 💐`;
    const body = `<ul style="margin:0 0 8px;padding-left:18px">${its.slice(0, 8).map(line).join("")}</ul>`
      + (its.length > 8 ? `<p style="margin:0 0 8px;color:#7A6A63">…and ${its.length - 8} more.</p>` : "");
    await send(email, subject, page({ title: "New on Swapfume", body, link: `${SITE}#/notifications`, button: "Open Swapfume", why: "You get at most one of these every 30 minutes, only for things you haven't seen yet." }));
    return json(200, { pushed, sent: "digest" });
  } catch (e) {
    console.error(e);
    return json(502, { error: "The email couldn't be sent.", detail: String(e).slice(0, 300) });
  }
});
