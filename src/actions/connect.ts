"use server";
import { randomBytes, createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
export async function connect(id: string, disconnect = false) {
  const ownerId = (await auth())?.user?.id;
  if (!ownerId) throw Error("Sign in");
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  if (
    !disconnect &&
    (!bot ||
      !process.env.TELEGRAM_BOT_TOKEN ||
      !process.env.TELEGRAM_WEBHOOK_SECRET)
  )
    return null;
  const token = randomBytes(24).toString("hex");
  await prisma.wishlist.update({
    where: { id, ownerId, ...(disconnect ? {} : { AND: {chatId: null} }) },
    data: disconnect
      ? { chatId: null, pairing: null, expires: null }
      : {
          pairing: createHash("sha256").update(token).digest("hex"),
          expires: new Date(Date.now() + 600000),
        },
  });
  revalidatePath("/wishlist/" + id);
  return disconnect ? null : "https://t.me/" + bot + "?start=" + token;
}
