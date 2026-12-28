import { prisma } from "../src/lib/prisma";
import { check, send } from "../src/lib/watch";
async function daily() {
  const items = await prisma.item.findMany({
    where: { isPurchased: false, sourceUrl: { not: null } },
    include: { wishlist: { select: { chatId: true } } },
  });
  for (const item of items) {
    try {
      await check(item, item.wishlist.chatId);
    } catch {
      console.error("Check failed", item.id);
      process.exitCode = 1;
    }
  }
  for (const alert of await prisma.alert.findMany({
    orderBy: { createdAt: "asc" },
    include: { item: { select: { wishlist: { select: { chatId: true } } } } },
  })) {
    try {
      if (alert.item.wishlist.chatId === alert.chatId) {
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
