export function loginDestination(returnTo: string | string[] | undefined) {
  return typeof returnTo === "string" &&
    /^\/wishlist\/[a-zA-Z0-9_-]{1,191}$/.test(returnTo)
    ? returnTo
    : "/dashboard";
}
