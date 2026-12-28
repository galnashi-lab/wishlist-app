"use server";
import { ensureTelegram, pairingLink } from "@/lib/telegram";
import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
export async function connect(id: string, disconnect = false) {
  const ownerId = (await auth())?.user?.id;
  if (!ownerId) throw Error("Sign in");
  await prisma.wishlist.findUniqueOrThrow({
    where: { id, ownerId },
    select: { id: true },
  });
  const pair = disconnect
    ? null
    : await ensureTelegram()
        .then(pairingLink)
        .catch(() => null);
  if (!disconnect && !pair) return null;
  if (pair) {
    await prisma.wishlist.update({
      where: { id, ownerId },
      data: {
        pairing: createHash("sha256").update(pair.token).digest("hex"),
        expires: new Date(Date.now() + 600000),
      },
    });
  } else {
    await prisma.$transaction([
      prisma.wishlist.updateMany({
        where: { ownerId },
        data: { chatId: null, pairing: null, expires: null },
      }),
      prisma.telegramChat.deleteMany({ where: { ownerId } }),
    ]);
  }
  revalidatePath("/wishlist/[id]", "page");
  return pair?.link ?? null;
}
