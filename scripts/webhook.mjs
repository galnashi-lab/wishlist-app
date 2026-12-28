const {
  TELEGRAM_BOT_TOKEN: token,
  TELEGRAM_WEBHOOK_SECRET: secret_token,
  TELEGRAM_BOT_USERNAME: username,
  APP_URL,
} = process.env;
if (
  !token ||
  !username ||
  !secret_token ||
  !APP_URL ||
  !/^[-_a-zA-Z0-9]{32,256}$/.test(secret_token)
)
  throw Error("Check bot settings in SETUP.md");
const url = new URL("/api/telegram", APP_URL);
if (url.protocol !== "https:" || url.username || url.password)
  throw Error("Use an HTTPS origin");
async function api(method, body) {
  const response = await fetch(
    "https://api.telegram.org/bot" + token + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) throw Error("Telegram rejected " + method);
  return (await response.json()).result;
}
if ((await api("getMe", {})).username !== username)
  throw Error("Wrong bot username");
await api("setWebhook", {
  url: url.href,
  secret_token,
  allowed_updates: ["message"],
  max_connections: 1,
});
console.log("Webhook registered for", username, url.href);
