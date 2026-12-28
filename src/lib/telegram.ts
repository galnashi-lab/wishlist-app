import { randomBytes } from "node:crypto";

export function pairingLink(username: string, group = false) {
  const token = randomBytes(24).toString("hex");
  return {
    token,
    link: `https://t.me/${username}?${group ? "startgroup" : "start"}=${token}`,
  };
}

let ready: { username: string; until: number } | undefined;

export async function telegramRequest(
  method: string,
  body: Record<string, unknown> = {},
) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw Error("Missing bot token");
  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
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
  if (!response.ok)
    throw Error(`Telegram rejected ${method} (${response.status})`);
  const data = await response.json();
  if (!data.ok) throw Error(`Telegram rejected ${method}`);
  return data.result;
}

export async function send(
  chatId: string,
  text: string,
  options: Record<string, unknown> = {},
) {
  return telegramRequest("sendMessage", {
    ...options,
    chat_id: chatId,
    text: text.slice(0, 4050),
    link_preview_options: { is_disabled: true },
  });
}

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
  const username: string = (await telegramRequest("getMe")).username;
  const expected = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
  if (
    !username ||
    !/^\w+$/.test(username) ||
    (expected && expected.toLowerCase() !== username.toLowerCase())
  )
    throw Error("Unexpected Telegram bot");
  const current = await telegramRequest("getWebhookInfo");
  if (current.url && current.url !== url.href)
    throw Error("Bot already registered to another webhook");
  await telegramRequest("setWebhook", {
    url: url.href,
    secret_token: secret,
    allowed_updates: ["message", "callback_query"],
    max_connections: 1,
  });
  if ((await telegramRequest("getWebhookInfo")).url !== url.href)
    throw Error("Webhook verification failed");
  ready = { username, until: Date.now() + 3600000 };
  return username;
}
