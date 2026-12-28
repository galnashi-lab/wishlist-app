import { prisma } from "../src/lib/prisma";
import { check, send } from "../src/lib/watch";
async function daily() {
  await prisma.telegramDraft.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
  const items = await prisma.item.findMany({
    where: { isPurchased: false, sourceUrl: { not: null } },
    include: { wishlist: { select: { ownerId: true } } },
  });
  const results: Record<string, number> = {};
  for (const item of items) {
    try {
      const status = await check(item, item.wishlist.ownerId);
      results[status] = (results[status] ?? 0) + 1;
    } catch {
      console.error("Check failed", item.id);
      process.exitCode = 1;
    }
  }
  console.log("Daily price checks:", JSON.stringify(results));
  for (const alert of await prisma.alert.findMany({
    orderBy: { createdAt: "asc" },
    include: { item: { select: { wishlist: { select: { ownerId: true } } } } },
  })) {
    try {
      if (
        await prisma.telegramChat.findUnique({
          where: { id: alert.chatId, ownerId: alert.item.wishlist.ownerId },
        })
      ) {
        await send(alert.chatId, alert.message);
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }
      await prisma.alert.delete({ where: { id: alert.id } });
    } catch {
      console.error("Alert pending", alert.id);
      process.exitCode = 1;
    }
  }
}
daily().finally(() => prisma.$disconnect());
