"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { itemDetails } from "@/lib/itemDetails";
import { product } from "@/lib/product";
import { check } from "@/lib/watch";
import { wishlistAccessScope } from "@/lib/wishlistAccess";
import { Category } from "@prisma/client";

async function requireAuth() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  return session.user;
}

async function ensureUser(user: {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}) {
  if (!user.id) return;
  return prisma.user.upsert({
    where: { id: user.id },
    update: {},
    create: {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
    },
  });
}

// ─── Wishlists ────────────────────────────────────────────────────────────────

export async function createWishlist(formData: FormData) {
  const user = await requireAuth();
  await ensureUser(user);
  const name = formData.get("name") as string;
  if (!name?.trim()) throw new Error("Name is required");
  const wishlist = await prisma.wishlist.create({
    data: { name: name.trim(), ownerId: user.id! },
  });
  revalidatePath("/dashboard");
  redirect(`/wishlist/${wishlist.id}`);
}

export async function renameWishlist(id: string, formData: FormData) {
  const user = await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 191)
    return "Enter a wishlist name of 1–191 characters.";
  await prisma.wishlist.update({
    where: { id, ownerId: user.id! },
    data: { name },
  });
  revalidatePath("/dashboard");
  revalidatePath("/wishlist/" + id);
}
export async function getWishlists() {
  const user = await requireAuth();

  const [owned, shared] = await Promise.all([
    prisma.wishlist.findMany({
      where: { ownerId: user.id! },
      select: {
        id: true,
        name: true,
        ownerId: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.wishlist.findMany({
      where: {
        ownerId: { not: user.id! },
        ...wishlistAccessScope({ id: user.id!, email: user.email }),
      },
      select: {
        id: true,
        name: true,
        ownerId: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { items: true } },
        owner: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return { owned, shared };
}

// ─── Sharing ──────────────────────────────────────────────────────────────────

export async function shareWishlist(wishlistId: string, email: string) {
  const user = await requireAuth();
  const normalized = email.trim().toLowerCase();
  if (!normalized) throw new Error("Email is required");
  if (normalized === user.email?.toLowerCase())
    throw new Error("You already own this list");

  // Verify the requester owns the wishlist
  const wishlist = await prisma.wishlist.findUnique({
    where: { id: wishlistId },
  });
  if (!wishlist || wishlist.ownerId !== user.id)
    throw new Error("Not authorized");

  await prisma.wishlistShare.upsert({
    where: { wishlistId_email: { wishlistId, email: normalized } },
    update: {},
    create: { wishlistId, email: normalized },
  });

  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function removeShare(wishlistId: string, email: string) {
  const user = await requireAuth();
  const wishlist = await prisma.wishlist.findUnique({
    where: { id: wishlistId },
  });
  if (!wishlist || wishlist.ownerId !== user.id)
    throw new Error("Not authorized");

  await prisma.wishlistShare.delete({
    where: { wishlistId_email: { wishlistId, email } },
  });

  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function getWishlistShares(wishlistId: string) {
  const user = await requireAuth();
  const wishlist = await prisma.wishlist.findUnique({
    where: { id: wishlistId },
  });
  if (!wishlist || wishlist.ownerId !== user.id) return [];

  return prisma.wishlistShare.findMany({
    where: { wishlistId },
    orderBy: { createdAt: "asc" },
  });
}

export async function canAccessWishlist(wishlistId: string): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.id) return false;
  const wishlist = await prisma.wishlist.findUnique({
    where: {
      id: wishlistId,
      ...wishlistAccessScope({
        id: session.user.id,
        email: session.user.email,
      }),
    },
    select: { id: true },
  });
  return !!wishlist;
}

// ─── URL Metadata Fetching ────────────────────────────────────────────────────

export async function fetchUrlMetadata(url: string): Promise<{
  image: string | null;
  price: number | null;
  currency: string | null;
  title: string | null;
}> {
  await requireAuth();
  return product(url);
}
async function access(wishlistId: string) {
  if (!(await canAccessWishlist(wishlistId))) throw Error("Access denied");
}
export async function addItem(wishlistId: string, formData: FormData) {
  await access(wishlistId);
  const user = await requireAuth();
  await ensureUser(user);

  const wishlist = await prisma.wishlist.findUnique({
    where: { id: wishlistId },
  });
  if (!wishlist) throw new Error("Wishlist not found");

  const details = await itemDetails(formData, true);
  const category = (formData.get("category") as Category) || "NICE_TO_HAVE";
  const maxRankItem = await prisma.item.findFirst({
    where: { wishlistId, category },
    orderBy: { rank: "desc" },
  });

  await prisma.item.create({
    data: {
      ...details,
      category,
      rank: (maxRankItem?.rank ?? -1) + 1,
      wishlistId,
    },
  });

  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function updateItem(
  itemId: string,
  wishlistId: string,
  formData: FormData,
) {
  await access(wishlistId);

  const details = await itemDetails(formData, false);
  const category = formData.get("category") as Category;
  await prisma.item.update({
    where: { id: itemId, wishlistId },
    data: {
      checkedAt: null,
      previousPrice: null,
      ...details,
      category,
    },
  });

  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function refreshItemMeta(itemId: string, wishlistId: string) {
  await access(wishlistId);

  const item = await prisma.item.findUnique({
    where: { id: itemId, wishlistId },
  });
  if (!item?.sourceUrl) return { updated: false, status: "skipped" as const };

  const list = await prisma.wishlist.findUniqueOrThrow({
    where: { id: wishlistId },
  });
  const status = await check(item, list.ownerId);
  revalidatePath("/wishlist/" + wishlistId);
  return { updated: status === "updated", status };
}
export async function refreshAllItems(wishlistId: string) {
  await access(wishlistId);
  const list = await prisma.wishlist.findUniqueOrThrow({
    where: { id: wishlistId },
    select: {
      ownerId: true,
      items: { where: { sourceUrl: { not: null }, isPurchased: false } },
    },
  });
  let updated = 0;
  let unavailable = 0;
  let currencyMismatches = 0;
  for (let offset = 0; offset < list.items.length; offset += 5) {
    const results = await Promise.allSettled(
      list.items
        .slice(offset, offset + 5)
        .map((item) => check(item, list.ownerId)),
    );
    for (const result of results) {
      if (result.status === "rejected" || result.value === "unavailable")
        unavailable++;
      else if (result.value === "updated") updated++;
      else if (result.value === "currency_mismatch") currencyMismatches++;
    }
  }

  revalidatePath(`/wishlist/${wishlistId}`);
  return { total: list.items.length, updated, unavailable, currencyMismatches };
}

export async function deleteItem(itemId: string, wishlistId: string) {
  await access(wishlistId);
  await prisma.item.delete({ where: { id: itemId, wishlistId } });
  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function moveItemToCategory(
  itemId: string,
  wishlistId: string,
  newCategory: Category,
  newIndex: number,
) {
  await access(wishlistId);
  // Shift existing items in target category to make room
  const siblings = await prisma.item.findMany({
    where: { wishlistId, category: newCategory, id: { not: itemId } },
    orderBy: { rank: "asc" },
  });
  siblings.splice(newIndex, 0, {
    id: itemId,
    wishlistId,
  } as (typeof siblings)[0]);
  await prisma.$transaction([
    prisma.item.update({
      where: { id: itemId, wishlistId },
      data: { category: newCategory, rank: newIndex },
    }),
    ...siblings
      .filter((s) => s.id !== itemId)
      .map((s, i) =>
        prisma.item.update({
          where: { id: s.id },
          data: { rank: i >= newIndex ? i + 1 : i },
        }),
      ),
  ]);
  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function reorderItems(
  wishlistId: string,
  category: Category,
  orderedIds: string[],
) {
  await access(wishlistId);
  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.item.update({ where: { id, wishlistId }, data: { rank: index } }),
    ),
  );
  revalidatePath(`/wishlist/${wishlistId}`);
}

export async function togglePurchased(itemId: string, wishlistId: string) {
  await access(wishlistId);
  const user = await requireAuth();
  await ensureUser(user);

  await prisma.$transaction(async (tx) => {
    const item = await tx.item.findUnique({
      where: { id: itemId, wishlistId },
    });
    if (!item) throw new Error("Item not found");
    await tx.item.update({
      where: { id: itemId, wishlistId },
      data: {
        isPurchased: !item.isPurchased,
        purchasedById: !item.isPurchased ? user.id! : null,
      },
    });
  });

  revalidatePath(`/wishlist/${wishlistId}`);
}
