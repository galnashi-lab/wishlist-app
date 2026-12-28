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
        data: {
          chatId: null,
          pairing: null,
          expires: null,
          groupPairing: null,
          groupPairingExpires: null,
        },
      }),
      prisma.telegramChat.deleteMany({ where: { ownerId } }),
    ]);
  }
  revalidatePath("/wishlist/[id]", "page");
  return pair?.link ?? null;
}

export async function linkTelegramGroup(id: string) {
  const ownerId = (await auth())?.user?.id;
  if (!ownerId) throw Error("Sign in");
  const chat = await prisma.telegramChat.findFirst({
    where: { ownerId },
    select: { id: true },
  });
  if (!chat) return null;
  const pair = pairingLink(await ensureTelegram(), true);
  await prisma.wishlist.update({
    where: { id, ownerId },
    data: {
      groupPairing: createHash("sha256").update(pair.token).digest("hex"),
      groupPairingExpires: new Date(Date.now() + 600000),
    },
  });
  return pair.link;
}

export async function unlinkTelegramGroup(id: string, chatId: string) {
  const ownerId = (await auth())?.user?.id;
  if (!ownerId) throw Error("Sign in");
  await prisma.telegramGroupWishlist.deleteMany({
    where: { chatId, wishlistId: id, wishlist: { ownerId } },
  });
  revalidatePath("/wishlist/" + id);
}
