import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { loginDestination } from "./loginDestination";

// Lightweight config for Edge-compatible proxy (no Prisma)
export const authConfig: NextAuthConfig = {
  trustHost: true,
  providers: [Google],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isLoginPage = nextUrl.pathname === "/login";

      if (!isLoggedIn && !isLoginPage) {
        const login = new URL("/login", nextUrl);
        const destination = loginDestination(nextUrl.pathname);
        if (destination !== "/dashboard")
          login.searchParams.set("returnTo", destination);
        return Response.redirect(login);
      }
      if (isLoggedIn && isLoginPage) {
        return Response.redirect(
          new URL(
            loginDestination(nextUrl.searchParams.get("returnTo") ?? undefined),
            nextUrl,
          ),
        );
      }
      return true;
    },
  },
};
