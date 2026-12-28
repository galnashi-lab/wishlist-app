import { prisma } from "./prisma";
import { product } from "./product";
import type { Item } from "@prisma/client";
export { send } from "./telegram";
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
export async function check(item: Item, ownerId: string, read = product) {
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
    if (changed) {
      const chats = await tx.telegramChat.findMany({
        where: { ownerId },
        select: { id: true },
      });
      if (chats.length) {
        await tx.alert.createMany({
          data: chats.map(({ id }) => ({
            chatId: id,
            itemId: item.id,
            message: `${item.name}\n${currency} ${item.price} → ${price}\n${item.sourceUrl}`,
          })),
        });
      }
    }
    return changed || item.price === null
      ? ("updated" as const)
      : ("unchanged" as const);
  });
}
