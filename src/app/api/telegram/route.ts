import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { product, productURL } from "@/lib/product";
import { send, telegramRequest } from "@/lib/telegram";

const pageSize = 12;
const choicePrompt = "Which wishlist should I add this item to?";

async function wishlistButtons(ownerId: string, draftId: string, page: number) {
  const wishlists = await prisma.wishlist.findMany({
    where: { ownerId },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: page * pageSize,
    take: pageSize + 1,
  });
  const rows = wishlists
    .slice(0, pageSize)
    .map(({ id, name }) => [
      { text: name.slice(0, 60), callback_data: `save:${draftId}:${id}` },
    ]);
  const navigation = [];
  if (page > 0)
    navigation.push({
      text: "‹ Previous",
      callback_data: `page:${draftId}:${page - 1}`,
    });
  if (wishlists.length > pageSize)
    navigation.push({
      text: "Next ›",
      callback_data: `page:${draftId}:${page + 1}`,
    });
  if (navigation.length) rows.push(navigation);
  return { inline_keyboard: rows };
}

async function pairChat(chatId: string, token: string) {
  const pairing = createHash("sha256").update(token).digest("hex");
  return prisma.$transaction(async (tx) => {
    const where = { pairing, expires: { gt: new Date() } };
    const list = await tx.wishlist.findFirst({
      where,
      select: { id: true, ownerId: true },
    });
    if (!list) return "Link expired. Get a new link from WishRank.";
    const chat = await tx.telegramChat.findUnique({ where: { id: chatId } });
    if (chat && chat.ownerId !== list.ownerId)
      return "This chat is linked to another WishRank account. Disconnect it there first.";

    const claimed = await tx.wishlist.updateMany({
      where: { id: list.id, ...where },
      data: { pairing: null, expires: null },
    });
    if (!claimed.count) return "Link expired. Get a new link from WishRank.";

    if (!chat)
      await tx.telegramChat.create({
        data: { id: chatId, ownerId: list.ownerId },
      });
    return "Connected! Send a product link and choose a wishlist.";
  });
}

type Callback = {
  id: string;
  data?: string;
  from: { id: number };
  message?: { chat: { id: number; type: string }; message_id: number };
};

async function chooseWishlist(callback: Callback) {
  const message = callback.message;
  if (message?.chat.type !== "private" || message.chat.id !== callback.from.id)
    return;
  const match = callback.data?.match(
    /^(save|page):([a-z0-9]{1,28}):([a-z0-9]{1,28})$/,
  );
  if (!match) return;
  const [, action, draftId, target] = match;
  const chatId = String(message.chat.id);
  const answer = (text?: string) =>
    telegramRequest("answerCallbackQuery", {
      callback_query_id: callback.id,
      text,
    }).catch(() => undefined);
  const edit = (
    text: string,
    inlineKeyboard = { inline_keyboard: [] } as Awaited<
      ReturnType<typeof wishlistButtons>
    >,
  ) =>
    telegramRequest("editMessageText", {
      chat_id: chatId,
      message_id: message.message_id,
      text,
      reply_markup: inlineKeyboard,
      link_preview_options: { is_disabled: true },
    });
  const draft = await prisma.telegramDraft.findUnique({
    where: { id: draftId, chatId },
    include: { chat: { select: { ownerId: true } } },
  });
  if (!draft || draft.expiresAt <= new Date()) {
    await answer("This choice expired. Send the product link again.");
    return;
  }
  if (draft.savedAt) {
    await answer("This item has already been saved.");
    return;
  }

  const ownerId = draft.chat.ownerId;
  if (action === "page") {
    const page = Number(target);
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) {
      await answer("That page is unavailable.");
      return;
    }
    await answer();
    await edit(choicePrompt, await wishlistButtons(ownerId, draft.id, page));
    return;
  }

  const list = await prisma.wishlist.findUnique({
    where: { id: target, ownerId },
    select: { id: true, name: true },
  });
  if (!list) {
    await answer("That wishlist is unavailable.");
    await edit(choicePrompt, await wishlistButtons(ownerId, draft.id, 0));
    return;
  }
  await answer("Adding item…");

  const meta = await product(draft.sourceUrl);
  const name = meta.title || new URL(draft.sourceUrl).hostname.slice(0, 180);
  const price = meta.currency ? meta.price : null;
  const saved = await prisma.$transaction(async (tx) => {
    // Claim the original message and save its item together. Retries and rapid taps
    // cannot save the same message twice, even when different lists are selected.
    const claimed = await tx.telegramDraft.updateMany({
      where: {
        id: draft.id,
        chatId,
        savedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { savedAt: new Date() },
    });
    if (!claimed.count) return false;
    const last = await tx.item.findFirst({
      where: { wishlistId: list.id, category: "NICE_TO_HAVE" },
      orderBy: { rank: "desc" },
      select: { rank: true },
    });
    await tx.item.create({
      data: {
        wishlistId: list.id,
        telegramUpdate: draft.telegramUpdate,
        name,
        sourceUrl: draft.sourceUrl,
        imageUrl: meta.image,
        price,
        currency: price === null ? null : meta.currency,
        checkedAt: price === null ? null : new Date(),
        rank: (last?.rank ?? -1) + 1,
      },
    });
    return true;
  });
  if (!saved) return;
  const confirmation = [
    `Saved to ${list.name}`,
    name,
    price === null
      ? "Price unavailable. You can edit it in WishRank."
      : `${meta.currency} ${price}`,
  ].join("\n");
  await edit(confirmation).catch(() => send(chatId, confirmation));
}

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret)
    return new Response(null, { status: 403 });
  const { message, update_id, callback_query } = await req.json();
  const ok = new Response("ok");
  if (!Number.isSafeInteger(update_id)) return ok;
  if (callback_query) {
    await chooseWishlist(callback_query);
    return ok;
  }
  if (message?.chat?.type !== "private") return ok;

  const chatId = String(message.chat.id);
  const text = String(message.text || message.caption || "").trim();
  const token = text.match(/^\/start ([a-f0-9]{48})$/)?.[1];
  if (token) {
    await send(chatId, await pairChat(chatId, token));
    return ok;
  }
  const chat = await prisma.telegramChat.findUnique({ where: { id: chatId } });
  if (!chat) {
    await send(
      chatId,
      "Open any wishlist you own in WishRank and select Connect Telegram.",
    );
    return ok;
  }

  const raw = text.match(/https:\/\/[^\s<>]+/i)?.[0];
  let url: URL;
  try {
    if (!raw) throw Error("No URL");
    url = productURL(raw);
  } catch {
    await send(chatId, "Send one HTTPS product link per message.");
    return ok;
  }

  const telegramUpdate = String(update_id);
  if (
    await prisma.item.findUnique({
      where: { telegramUpdate },
      select: { id: true },
    })
  )
    return ok;
  const draft = await prisma.telegramDraft.upsert({
    where: { telegramUpdate },
    create: {
      telegramUpdate,
      chatId,
      sourceUrl: url.href,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    update: {},
  });
  if (draft.chatId !== chatId || draft.savedAt || draft.expiresAt <= new Date())
    return ok;

  const replyMarkup = await wishlistButtons(chat.ownerId, draft.id, 0);
  if (!replyMarkup.inline_keyboard.length) {
    await send(
      chatId,
      "Create a wishlist in WishRank, then send your link again.",
    );
    return ok;
  }
  await send(chatId, choicePrompt, {
    reply_markup: replyMarkup,
    reply_parameters: {
      message_id: message.message_id,
      allow_sending_without_reply: true,
    },
  });
  return ok;
}
