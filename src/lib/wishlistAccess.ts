import type { Prisma } from "@prisma/client";

export function wishlistAccessScope(
  user: { id: string; email?: string | null },
  { includeInvitations = true } = {},
) {
  const email = user.email?.trim().toLowerCase();
  const linkedAccounts = (process.env.WISHLIST_SHARED_ACCOUNTS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const access: Prisma.WishlistWhereInput[] = [{ ownerId: user.id }];

  if (email && includeInvitations) access.push({ shares: { some: { email } } });
  if (email && linkedAccounts.includes(email)) {
    access.push({
      owner: {
        email: { in: linkedAccounts.filter((account) => account !== email) },
      },
    });
  }

  return { OR: access };
}
