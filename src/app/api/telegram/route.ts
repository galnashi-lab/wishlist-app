import { createHash } from "node:crypto";
import type { Prisma, TelegramDraft } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { product, productURL } from "@/lib/product";
import { wishlistAccessScope } from "@/lib/wishlistAccess";
import { ensureTelegram, send, telegramRequest } from "@/lib/telegram";

const pageSize = 12;
const choicePrompt = "Which wishlist should I add this item to?";

type InlineKeyboard = {
  inline_keyboard: (
    { text: string; callback_data: string } | { text: string; url: string }
  )[][];
};

function appButton(text: string, path: string): InlineKeyboard {
  const origin = process.env.APP_URL;
  const url = origin ? URL.parse(path, origin) : null;
  return {
    inline_keyboard:
      url?.protocol === "https:" && !url.username && !url.password
        ? [[{ text, url: url.href }]]
        : [],
  };
}

function wishlistScope(
  chatId: string,
  ownerId: string | null,
  ownerEmail: string | null,
): Prisma.WishlistWhereInput {
  return ownerId
    ? wishlistAccessScope(
        { id: ownerId, email: ownerEmail },
        { includeInvitations: false },
      )
    : { telegramGroups: { some: { chatId } } };
}

async function wishlistCreator(
  ownerId: string | null,
  groupSenderId: string | null,
) {
  if (ownerId || !groupSenderId) return ownerId;
  const personalChat = await prisma.telegramChat.findUnique({
    where: { id: groupSenderId },
    select: { ownerId: true },
  });
  return personalChat?.ownerId ?? null;
}

async function wishlistButtons(
  chatId: string,
  ownerId: string | null,
  ownerEmail: string | null,
  draftId: string,
  page: number,
  groupSenderId: string | null,
) {
  const wishlists = await prisma.wishlist.findMany({
    where: wishlistScope(chatId, ownerId, ownerEmail),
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
  if (await wishlistCreator(ownerId, groupSenderId))
    rows.push([{ text: "+ New wishlist", callback_data: `new:${draftId}` }]);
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

async function pairGroup(
  chatId: string,
  senderId: string,
  title: string,
  token: string,
) {
  const groupPairing = createHash("sha256").update(token).digest("hex");
  return prisma.$transaction(async (tx) => {
    const personal = await tx.telegramChat.findUnique({
      where: { id: senderId },
      select: { ownerId: true },
    });
    if (!personal?.ownerId)
      return "Open the invitation from the Telegram account you connected to WishRank.";
    const where = {
      ownerId: personal.ownerId,
      groupPairing,
      groupPairingExpires: { gt: new Date() },
    };
    const list = await tx.wishlist.findFirst({
      where,
      select: { id: true, name: true },
    });
    if (!list) return "This invitation expired or belongs to another account.";

    const claimed = await tx.wishlist.updateMany({
      where: { id: list.id, ...where },
      data: { groupPairing: null, groupPairingExpires: null },
    });
    if (!claimed.count) return "This invitation was already used.";

    await tx.telegramChat.upsert({
      where: { id: chatId },
      create: { id: chatId, groupTitle: title },
      update: { groupTitle: title },
    });
    await tx.telegramGroupWishlist.upsert({
      where: { chatId_wishlistId: { chatId, wishlistId: list.id } },
      create: { chatId, wishlistId: list.id },
      update: {},
    });
    return `${list.name} is linked to this group. Anyone here can send /add followed by a product link.`;
  });
}

function isGroup(type?: string) {
  return type === "group" || type === "supergroup";
}

type Callback = {
  id: string;
  data?: string;
  from: { id: number };
  message?: {
    chat: { id: number; type: string };
    message_id: number;
    reply_to_message?: { message_id: number };
    is_topic_message?: boolean;
    message_thread_id?: number;
  };
};

async function chooseWishlist(callback: Callback) {
  const message = callback.message;
  if (!message) return;
  const group = isGroup(message.chat.type);
  if (
    !group &&
    (message.chat.type !== "private" || message.chat.id !== callback.from.id)
  )
    return;
  const match = callback.data?.match(
    /^(?:(save|page):([a-z0-9]{1,28}):([a-z0-9]{1,28})|new:([a-z0-9]{1,28}))$/,
  );
  if (!match) return;
  const [, action, existingDraftId, target, newDraftId] = match;
  const draftId = existingDraftId ?? newDraftId;
  const chatId = String(message.chat.id);
  const answer = (text?: string) =>
    telegramRequest("answerCallbackQuery", {
      callback_query_id: callback.id,
      text,
    }).catch(() => undefined);
  const edit = (
    text: string,
    keyboard: InlineKeyboard = { inline_keyboard: [] },
  ) =>
    telegramRequest("editMessageText", {
      chat_id: chatId,
      message_id: message.message_id,
      text,
      reply_markup: keyboard,
      link_preview_options: { is_disabled: true },
    });
  const draft = await prisma.telegramDraft.findUnique({
    where: { id: draftId, chatId },
    include: {
      chat: { select: { ownerId: true, owner: { select: { email: true } } } },
    },
  });
  if (group && draft && draft.groupSenderId !== String(callback.from.id)) {
    await answer(
      "Only the member who posted the link can choose its wishlist.",
    );
    return;
  }
  if (!draft || draft.expiresAt <= new Date()) {
    await answer("This choice expired. Send the product link again.");
    return;
  }
  if (draft.savedAt) {
    await answer("This item has already been saved.");
    return;
  }

  const ownerId = draft.chat.ownerId;
  const ownerEmail = draft.chat.owner?.email ?? null;
  if (newDraftId) {
    if (!(await wishlistCreator(ownerId, draft.groupSenderId))) {
      await answer(
        "Connect your Telegram account in WishRank to create a wishlist.",
      );
      return;
    }
    await answer();
    const prompt = await send(
      chatId,
      group
        ? "Reply with a name for the new wishlist to share with this group."
        : "Reply with a name for the new wishlist.",
      {
        reply_markup: {
          force_reply: true,
          selective: group && !!message.reply_to_message,
          input_field_placeholder: "Wishlist name",
        },
        message_thread_id: message.is_topic_message
          ? message.message_thread_id
          : undefined,
        reply_parameters: {
          message_id: group
            ? (message.reply_to_message?.message_id ?? message.message_id)
            : message.message_id,
          allow_sending_without_reply: true,
        },
      },
    );
    await prisma.telegramDraft.updateMany({
      where: { id: draft.id, chatId, savedAt: null },
      data: { namePromptId: prompt.message_id },
    });
    return;
  }

  if (action === "page") {
    const page = Number(target);
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) {
      await answer("That page is unavailable.");
      return;
    }
    await answer();
    await edit(
      choicePrompt,
      await wishlistButtons(
        chatId,
        ownerId,
        ownerEmail,
        draft.id,
        page,
        draft.groupSenderId,
      ),
    );
    return;
  }

  const list = await prisma.wishlist.findFirst({
    where: { id: target, ...wishlistScope(chatId, ownerId, ownerEmail) },
    select: { id: true, name: true },
  });
  if (!list) {
    await answer("That wishlist is unavailable.");
    await edit(
      choicePrompt,
      await wishlistButtons(
        chatId,
        ownerId,
        ownerEmail,
        draft.id,
        0,
        draft.groupSenderId,
      ),
    );
    return;
  }
  await answer("Adding item…");

  const confirmation = await saveDraft(draft, { list });
  if (confirmation)
    await edit(confirmation.text, confirmation.replyMarkup).catch(() =>
      send(chatId, confirmation.text, {
        reply_markup: confirmation.replyMarkup,
        message_thread_id: message.is_topic_message
          ? message.message_thread_id
          : undefined,
      }),
    );
}

async function saveDraft(
  draft: TelegramDraft,
  destination:
    | { list: { id: string; name: string } }
    | { ownerId: string; name: string; promptId: number },
) {
  const existing = "list" in destination;
  const meta = await product(draft.sourceUrl);
  const name = meta.title || new URL(draft.sourceUrl).hostname.slice(0, 180);
  const price = meta.currency ? meta.price : null;
  const savedList = await prisma.$transaction(async (tx) => {
    if (draft.groupSenderId && existing) {
      const link = await tx.telegramGroupWishlist.findUnique({
        where: {
          chatId_wishlistId: {
            chatId: draft.chatId,
            wishlistId: destination.list.id,
          },
        },
        select: { wishlistId: true },
      });
      if (!link) return null;
    }
    if (draft.groupSenderId && !existing) {
      const creator = await tx.telegramChat.findUnique({
        where: { id: draft.groupSenderId, ownerId: destination.ownerId },
        select: { id: true },
      });
      if (!creator) return null;
    }
    // Claim the original message and save its item together. Retries and rapid taps
    // cannot save the same message twice, even when different lists are selected.
    const claimed = await tx.telegramDraft.updateMany({
      where: {
        id: draft.id,
        chatId: draft.chatId,
        namePromptId: existing ? undefined : destination.promptId,
        savedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { savedAt: new Date() },
    });
    if (!claimed.count) return null;
    const list = existing
      ? destination.list
      : await tx.wishlist.create({
          data: { ownerId: destination.ownerId, name: destination.name },
          select: { id: true, name: true },
        });
    if (draft.groupSenderId && !existing) {
      await tx.telegramGroupWishlist.create({
        data: { chatId: draft.chatId, wishlistId: list.id },
      });
    }
    const last = existing
      ? await tx.item.findFirst({
          where: { wishlistId: list.id, category: "NICE_TO_HAVE" },
          orderBy: { rank: "desc" },
          select: { rank: true },
        })
      : null;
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
    return list;
  });
  if (!savedList) return null;
  return {
    text: [
      `Saved to ${savedList.name}`,
      name,
      price === null
        ? "Price unavailable. You can edit it in WishRank."
        : `${meta.currency} ${price}`,
    ].join("\n"),
    replyMarkup: appButton(
      "Open wishlist",
      `/wishlist/${encodeURIComponent(savedList.id)}`,
    ),
  };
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
  const group = isGroup(message?.chat?.type);
  if (message?.chat?.type !== "private" && !group) return ok;

  const chatId = String(message.chat.id);
  const reply = (text: string, options: Record<string, unknown> = {}) =>
    send(chatId, text, {
      message_thread_id: message.is_topic_message
        ? message.message_thread_id
        : undefined,
      ...options,
    });
  const text = String(message.text || message.caption || "").trim();
  const senderId = String(message.from?.id ?? "");
  const command = text.match(/^\/(start|add)(?:@(\w+))?(?:\s+([\s\S]*))?$/);
  if (
    command?.[2] &&
    command[2].toLowerCase() !== (await ensureTelegram()).toLowerCase()
  )
    return ok;
  const token =
    command?.[1] === "start" && /^[a-f0-9]{48}$/.test(command[3] ?? "")
      ? command[3]
      : null;
  if (token) {
    const pairingResult = group
      ? await pairGroup(
          chatId,
          senderId,
          String(message.chat.title ?? "Telegram group").slice(0, 191),
          token,
        )
      : await pairChat(chatId, token);
    await reply(pairingResult, {
      reply_markup: appButton("Open WishRank", "/dashboard"),
    });
    return ok;
  }
  if (command?.[1] === "start") {
    const chat = await prisma.telegramChat.findUnique({
      where: { id: chatId },
      select: { id: true },
    });
    const help = chat
      ? group
        ? "Send /add followed by a product link to choose a wishlist."
        : "Send a product link to choose a wishlist."
      : group
        ? "A wishlist owner needs to link a list to this group from WishRank."
        : "Open any wishlist you own in WishRank and select Connect Telegram.";
    await reply(help, {
      reply_markup: appButton("Open WishRank", "/dashboard"),
    });
    return ok;
  }
  const promptId = message.reply_to_message?.message_id;
  if (
    group &&
    (!senderId ||
      message.from?.is_bot ||
      (command?.[1] !== "add" && !Number.isSafeInteger(promptId)))
  )
    return ok;

  const chat = await prisma.telegramChat.findUnique({
    where: { id: chatId },
    include: { owner: { select: { email: true } } },
  });
  if (!chat) {
    if (group && command?.[1] !== "add") return ok;
    await reply(
      group
        ? "A wishlist owner needs to link a list to this group from WishRank."
        : "Open any wishlist you own in WishRank and select Connect Telegram.",
    );
    return ok;
  }

  if (Number.isSafeInteger(promptId)) {
    const draft = await prisma.telegramDraft.findUnique({
      where: { chatId_namePromptId: { chatId, namePromptId: promptId } },
    });
    if (draft && (!group || draft.groupSenderId === senderId)) {
      if (draft.savedAt) {
        await reply("This item has already been saved.");
      } else if (draft.expiresAt <= new Date()) {
        await reply("This choice expired. Send the product link again.");
      } else if (!text || text.length > 191 || !message.text) {
        await reply(
          "Reply to the name prompt with a wishlist name (1–191 characters).",
        );
      } else {
        const creator = await wishlistCreator(
          chat.ownerId,
          draft.groupSenderId,
        );
        if (!creator) {
          await reply(
            "Connect your Telegram account in WishRank to create a wishlist.",
            {
              reply_markup: appButton("Open WishRank", "/dashboard"),
            },
          );
          return ok;
        }
        const confirmation = await saveDraft(draft, {
          ownerId: creator,
          name: text,
          promptId,
        });
        if (confirmation)
          await reply(confirmation.text, {
            reply_markup: confirmation.replyMarkup,
          });
      }
      return ok;
    }
  }

  if (group && command?.[1] !== "add") return ok;

  const raw = (group ? (command?.[3] ?? "") : text).match(
    /https:\/\/[^\s<>]+/i,
  )?.[0];
  let url: URL;
  try {
    if (!raw) throw Error("No URL");
    url = productURL(raw);
  } catch {
    await reply(
      group
        ? "Use /add followed by one HTTPS product link."
        : "Send one HTTPS product link per message.",
    );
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
      groupSenderId: group ? senderId : null,
      sourceUrl: url.href,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    update: {},
  });
  if (draft.chatId !== chatId || draft.savedAt || draft.expiresAt <= new Date())
    return ok;

  const replyMarkup = await wishlistButtons(
    chatId,
    chat.ownerId,
    chat.owner?.email ?? null,
    draft.id,
    0,
    draft.groupSenderId,
  );
  if (!replyMarkup.inline_keyboard.length) {
    await reply(
      "A wishlist owner needs to link a list to this group from WishRank.",
    );
    return ok;
  }
  await reply(choicePrompt, {
    reply_markup: replyMarkup,
    reply_parameters: {
      message_id: message.message_id,
      allow_sending_without_reply: true,
    },
  });
  return ok;
}
