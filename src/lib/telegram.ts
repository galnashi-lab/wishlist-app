import { randomBytes } from "node:crypto";

export function pairingLink(username: string) {
  const token = randomBytes(24).toString("hex");
  return { token, link: "https://t.me/" + username + "?start=" + token };
}

let ready: { username: string; until: number } | undefined;

export async function ensureTelegram() {
  if (ready && ready.until > Date.now()) return ready.username;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const origin = process.env.APP_URL;
  if (!token || !secret || !origin || !/^[-_a-zA-Z0-9]{1,256}$/.test(secret))
    throw Error("Missing Telegram configuration");
  const url = new URL("/api/telegram", origin);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Invalid app origin");
  async function api(method: string, body: Record<string, unknown> = {}) {
    const res = await fetch(
      "https://api.telegram.org/bot" + token + "/" + method,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
        redirect: "error",
      },
    ).catch(() => {
      throw Error("Telegram unavailable");
    });
    if (!res.ok)
      throw Error("Telegram rejected " + method + " (" + res.status + ")");
    const data = await res.json();
    if (!data.ok) throw Error("Telegram rejected " + method);
    return data.result;
  }
  const username: string = (await api("getMe")).username;
  const expected = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
  if (
    !username ||
    !/^\w+$/.test(username) ||
    (expected && expected.toLowerCase() !== username.toLowerCase())
  )
    throw Error("Unexpected Telegram bot");
  const current = await api("getWebhookInfo");
  if (current.url && current.url !== url.href)
    throw Error("Bot already registered to another webhook");
  await api("setWebhook", {
    url: url.href,
    secret_token: secret,
    allowed_updates: ["message"],
    max_connections: 1,
  });
  if ((await api("getWebhookInfo")).url !== url.href)
    throw Error("Webhook verification failed");
  ready = { username, until: Date.now() + 3600000 };
  return username;
}
