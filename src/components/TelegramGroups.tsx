"use client";

import { useEffect, useState, useTransition } from "react";
import { linkTelegramGroup, unlinkTelegramGroup } from "@/actions/connect";
import { Button } from "@/components/ui/button";

export default function TelegramGroups({
  wishlistId,
  linked,
  groups,
}: {
  wishlistId: string;
  linked: boolean;
  groups: { id: string; title: string }[];
}) {
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!invite) return;
    const timeout = setTimeout(() => setInvite(""), 600000);
    return () => clearTimeout(timeout);
  }, [invite]);

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm text-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Telegram groups</h2>
          <p className="text-slate-600">
            {linked
              ? "Members of linked groups can add to this wishlist using /add followed by a product link."
              : "Connect your private Telegram chat to link this wishlist to a group."}
          </p>
        </div>
        {linked &&
          (invite ? (
            <a
              href={invite}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-indigo-700 underline"
            >
              Choose a group in Telegram
            </a>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError("");
                  try {
                    const url = await linkTelegramGroup(wishlistId);
                    if (url) setInvite(url);
                    else setError("Connect your private Telegram chat first.");
                  } catch {
                    setError("Couldn’t get a group link. Try again.");
                  }
                })
              }
            >
              Link Telegram group
            </Button>
          ))}
      </div>
      {groups.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {groups.map(({ id, title }) => (
            <li
              className="flex items-center justify-between gap-2 py-2"
              key={id}
            >
              <span>{title}</span>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                aria-label={`Unlink ${title}`}
                onClick={() =>
                  start(async () => {
                    setError("");
                    try {
                      await unlinkTelegramGroup(wishlistId, id);
                      setInvite("");
                    } catch {
                      setError("Couldn’t unlink the group. Try again.");
                    }
                  })
                }
              >
                Unlink
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
