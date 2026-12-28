import { test } from "node:test";
import assert from "node:assert/strict";
import { ensureTelegram, pairingLink } from "../src/lib/telegram";
test("discover bot, protect existing webhooks and verify registration", async (t) => {
  Object.assign(process.env, {
    APP_URL: "https://example.org",
    TELEGRAM_BOT_TOKEN: "test",
    TELEGRAM_WEBHOOK_SECRET: "secret",
    TELEGRAM_BOT_USERNAME: "",
  });
  let url = "https://elsewhere.example";
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const method = input.split("/").pop();
      if (method === "setWebhook") {
        const body = JSON.parse(String(init.body));
        assert.equal(body.secret_token, "secret");
        assert.deepEqual(body.allowed_updates, ["message", "callback_query"]);
        url = body.url;
      }
      return Response.json({
        ok: true,
        result: method === "getMe" ? { username: "test_bot" } : { url },
      });
    },
  );
  await assert.rejects(ensureTelegram(), /another webhook/);
  url = "";
  const pair = pairingLink(await ensureTelegram());
  assert.equal(url, "https://example.org/api/telegram");
  assert.match(pair.link, /^https:\/\/t.me\/test_bot\?start=[a-f0-9]{48}$/);
});
