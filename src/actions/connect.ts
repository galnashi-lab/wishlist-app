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
  await prisma.wishlist.update({
    where: { id, ownerId, ...(disconnect ? {} : { AND: { chatId: null } }) },
    data: !pair
      ? { chatId: null, pairing: null, expires: null }
      : {
          pairing: createHash("sha256").update(pair.token).digest("hex"),
          expires: new Date(Date.now() + 600000),
        },
  });
  revalidatePath("/wishlist/" + id);
  return pair?.link ?? null;
}
