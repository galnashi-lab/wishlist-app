import { prisma } from "./prisma";
import { product } from "./product";
import type { Item } from "@prisma/client";
export async function send(chat_id: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw Error("Missing bot token");
  const r = await fetch(
    "https://api.telegram.org/bot" + token + "/sendMessage",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id,
        text: text.slice(0, 4050),
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!r.ok) throw Error("Telegram delivery failed");
}
export function compare(
  item: Pick<Item, "price" | "currency">,
  next: Pick<Item, "price" | "currency">,
) {
  if (
    !next.price ||
    !next.currency ||
    (item.currency && item.currency.toUpperCase() !== next.currency) ||
    (item.price !== null && !item.currency)
  )
    return null;
  return {
    price: next.price,
    currency: next.currency,
    changed: item.price !== null && next.price !== item.price,
  };
}
export async function check(item: Item, chatId: string | null, read = product) {
  if (!item.sourceUrl || item.isPurchased) return "skipped";
  const observed = await read(item.sourceUrl);
  if (observed.price === null || !observed.currency) return "unavailable";
  const next = compare(item, observed);
  if (!next) return "currency_mismatch";
  const { price, currency, changed } = next;
  return prisma.$transaction(async (tx) => {
    const result = await tx.item.updateMany({
      where: { id: item.id, updatedAt: item.updatedAt, isPurchased: false },
      data: {
        price,
        currency,
        checkedAt: new Date(),
        previousPrice: changed ? item.price : undefined,
      },
    });
    if (!result.count) return "skipped" as const;
    if (chatId && changed)
      await tx.alert.create({
        data: {
          chatId,
          itemId: item.id,
          message: `${item.name}\n${currency} ${item.price} → ${price}\n${item.sourceUrl}`,
        },
      });
    return changed || item.price === null
      ? ("updated" as const)
      : ("unchanged" as const);
  });
}
