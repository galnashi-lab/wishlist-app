import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { product, productURL } from "@/lib/product";
import { send } from "@/lib/watch";
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret)
    return new Response(null, { status: 403 });
  const { message, update_id } = await req.json();
  const ok = new Response("ok");
  if (message?.chat?.type !== "private" || !Number.isSafeInteger(update_id))
    return ok;
  const chatId = String(message.chat.id);
  const text = String(message.text || message.caption || "").trim();
  const reply = async (msg: string) => {
    await send(chatId, msg);
    return ok;
  };
  const token = text.match(/^\/start ([a-f0-9]{48})$/)?.[1];
  const list = await prisma.wishlist.findUnique({ where: { chatId } });
  if (token) {
    if (list)
      return reply(
        "Already linked to " +
          list.name +
          ". Disconnect there before switching.",
      );
    const pairing = createHash("sha256").update(token).digest("hex");
    const result = await prisma.wishlist.updateMany({
      where: { pairing, expires: { gt: new Date() }, chatId: null },
      data: { chatId, pairing: null, expires: null },
    });
    return reply(
      result.count
        ? "Connected! Send a product link."
        : "Link expired. Get a new link from your wishlist.",
    );
  }
  if (!list)
    return reply("Open your wishlist and select Connect Telegram first.");
  const raw = text.match(/https:\/\/[^\s<>]+/i)?.[0];
  if (!raw) return reply("Send one HTTPS product link per message.");
  let url;
  try {
    url = productURL(raw);
  } catch {
    return reply("Please send a valid HTTPS product URL.");
  }
  const telegramUpdate = String(update_id);
  if (await prisma.item.findUnique({ where: { telegramUpdate } })) return ok;
  const meta = await product(raw);
  const name = meta.title || url.hostname.slice(0, 180);
  await prisma.$transaction(async (tx) => {
    const current = await tx.wishlist.findUnique({
      where: { id: list.id, chatId },
    });
    if (!current) return;
    await tx.item.upsert({
      where: { telegramUpdate },
      update: {},
      create: {
        wishlistId: list.id,
        telegramUpdate,
        name,
        sourceUrl: raw,
        imageUrl: meta.image,
        price: meta.currency ? meta.price : null,
        currency: meta.currency,
        checkedAt: meta.price && meta.currency ? new Date() : null,
      },
    });
  });
  return reply(
    "Saved to " +
      list.name +
      "\n" +
      name +
      "\n" +
      (meta.price && meta.currency
        ? meta.currency + " " + meta.price
        : "Price unavailable. You can edit it in the app."),
  );
}
