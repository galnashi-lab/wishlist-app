"use client";
import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Item } from "@prisma/client";
import { connect } from "@/actions/connect";
import EditItemDialog from "./EditItemDialog";
import DeleteItemButton from "./DeleteItemButton";
import { Send, ArrowUpRight, Pencil, Bookmark } from "lucide-react";
export default function Tracker({
  id,
  items,
  owner,
  linked,
  children,
}: {
  id: string;
  items: Omit<Item, "telegramUpdate">[];
  owner: boolean;
  linked: boolean;
  children: React.ReactNode;
}) {
  const [link, setLink] = useState("");
  const [board, setBoard] = useState(false);
  const [editing, edit] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    function refresh() {
      router.refresh();
    }
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);
  useEffect(() => {
    if (link.startsWith("https") && !linked) {
      const timer = setTimeout(() => setLink(""), 600000);
      return () => clearTimeout(timer);
    }
  }, [link, linked]);
  const selected = items.find((i) => i.id === editing);
  return (
    <section className="space-y-5">
      {owner && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-indigo-950 p-5 text-white">
          <Send />
          <div className="flex-1 min-w-44">
            <strong>
              {linked ? "Telegram connected" : "Save from Telegram"}
            </strong>
            <p className="text-sm text-indigo-200">
              {linked
                ? "Send a link to the bot, then choose one of your wishlists."
                : "Connect once to save links to any wishlist you own and get price alerts."}
            </p>
          </div>
          {!linked && link.startsWith("https") ? (
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href={link}
            >
              Open Telegram and tap Start (10 min)
            </a>
          ) : (
            <button
              className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-indigo-950"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  setLink(
                    (await connect(id, linked)) ??
                      (linked
                        ? ""
                        : "Telegram unavailable. Try connecting again."),
                  );
                })
              }
            >
              {busy
                ? "Please wait…"
                : linked
                  ? "Disconnect Telegram"
                  : "Connect Telegram"}
            </button>
          )}
          {link === "Telegram unavailable. Try connecting again." && (
            <small>{link}</small>
          )}
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-lg">Saved items · {items.length}</h2>
        <button
          className="text-sm text-indigo-700"
          onClick={() => setBoard(!board)}
        >
          {board ? "List view" : "Priority board"}
        </button>
      </div>
      {board ? (
        children
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm">
          {!items.length && (
            <p className="p-8 text-center text-slate-500">
              Add your first item above or send a link via Telegram.
            </p>
          )}
          {items.map((i) => (
            <div key={i.id} className="flex items-center gap-3 p-4">
              {i.imageUrl ? (
                <img
                  alt=""
                  referrerPolicy="no-referrer"
                  className="size-14 rounded-xl object-contain"
                  src={i.imageUrl}
                />
              ) : (
                <Bookmark className="mx-4 text-indigo-400" />
              )}
              <div className="min-w-0 flex-1">
                <a
                  className="block truncate font-medium hover:underline"
                  href={
                    i.sourceUrl && /^https?:\/\//i.test(i.sourceUrl)
                      ? i.sourceUrl
                      : undefined
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {i.name}
                  {i.sourceUrl && <ArrowUpRight className="inline" size={15} />}
                </a>
                <p className="text-xs text-slate-500">
                  {i.isPurchased
                    ? "Purchased"
                    : i.checkedAt
                      ? "Checked " +
                        new Date(i.checkedAt).toISOString().slice(0, 10)
                      : i.sourceUrl
                        ? "Awaiting price check"
                        : "Manual item"}
                </p>
              </div>
              <div className="text-right text-sm font-semibold tabular-nums">
                {i.price === null ? "—" : (i.currency ?? "") + " " + i.price}
                {i.previousPrice !== null && i.price !== null && (
                  <div
                    className={
                      i.price < i.previousPrice
                        ? "text-emerald-700"
                        : "text-orange-700"
                    }
                  >
                    {i.price < i.previousPrice ? "↓" : "↑"} from{" "}
                    {i.previousPrice}
                  </div>
                )}
              </div>
              <button
                aria-label={"Edit " + i.name}
                className="p-2 text-indigo-700"
                onClick={() => edit(i.id)}
              >
                <Pencil size={16} />
              </button>
              <DeleteItemButton item={i} wishlistId={id} />
            </div>
          ))}
        </div>
      )}
      {selected && (
        <EditItemDialog
          item={selected}
          wishlistId={id}
          open
          onClose={() => edit("")}
        />
      )}
    </section>
  );
}
