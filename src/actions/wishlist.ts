"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { product, productURL } from "@/lib/product";
import { check } from "@/lib/watch";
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

export async function getWishlists() {
  const user = await requireAuth();
  const email = user.email ?? "";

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
      where: { shares: { some: { email } } },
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
    where: { id: wishlistId },
    include: { shares: true },
  });
  if (!wishlist) return false;
  if (wishlist.ownerId === session.user.id) return true;
  return wishlist.shares.some(
    (s) => s.email === session.user?.email?.toLowerCase(),
  );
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

  const name = formData.get("name") as string;
  const sourceUrl = formData.get("sourceUrl") as string;
  const price = formData.get("price")
    ? parseFloat(formData.get("price") as string)
    : null;
  const currency =
    (formData.get("currency") as string)?.trim().toUpperCase() || null;
  const imageUrlInput = formData.get("imageUrl") as string;
  const category = (formData.get("category") as Category) || "NICE_TO_HAVE";

  if (!name?.trim()) throw new Error("Item name is required");

  const imageUrl = imageUrlInput?.trim() || null;
  const maxRankItem = await prisma.item.findFirst({
    where: { wishlistId, category },
    orderBy: { rank: "desc" },
  });

  await prisma.item.create({
    data: {
      name: name.trim(),
      sourceUrl: sourceUrl?.trim() ? productURL(sourceUrl.trim()).href : null,
      price,
      currency: price !== null ? currency : null,
      imageUrl,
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

  const name = formData.get("name") as string;
  const sourceUrl = formData.get("sourceUrl") as string;
  const price = formData.get("price")
    ? parseFloat(formData.get("price") as string)
    : null;
  const currency =
    (formData.get("currency") as string)?.trim().toUpperCase() || null;
  const imageUrlInput = formData.get("imageUrl") as string;
  const category = formData.get("category") as Category;

  if (!name?.trim()) throw new Error("Item name is required");

  const imageUrl = imageUrlInput?.trim() || null;
  await prisma.item.update({
    where: { id: itemId, wishlistId },
    data: {
      checkedAt: null,
      previousPrice: null,
      name: name.trim(),
      sourceUrl: sourceUrl?.trim() ? productURL(sourceUrl.trim()).href : null,
      price,
      currency: price !== null ? currency : null,
      imageUrl,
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
  if (!item?.sourceUrl) return { updated: false, reason: "no_url" };

  const list = await prisma.wishlist.findUniqueOrThrow({
    where: { id: wishlistId },
  });
  const updated = await check(item, list.chatId);
  revalidatePath("/wishlist/" + wishlistId);
  return { updated };
}
export async function refreshAllItems(wishlistId: string) {
  await access(wishlistId);

  const items = await prisma.item.findMany({
    where: { wishlistId, sourceUrl: { not: null } },
  });

  // Run in parallel with a concurrency cap of 5
  const results = await Promise.allSettled(
    items.map((item) => refreshItemMeta(item.id, wishlistId)),
  );

  const updated = results.filter(
    (r) => r.status === "fulfilled" && r.value.updated,
  ).length;

  revalidatePath(`/wishlist/${wishlistId}`);
  return { total: items.length, updated };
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
