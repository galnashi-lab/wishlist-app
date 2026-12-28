"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { renameWishlist } from "@/actions/wishlist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export default function RenameWishlistDialog({
  id,
  name,
}: {
  id: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(formData: FormData) {
    setError("");
    setPending(true);
    try {
      const result = await renameWishlist(id, formData);
      if (result) setError(result);
      else setOpen(false);
    } catch {
      setError("Couldn’t rename this wishlist. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError("");
      }}
    >
      <DialogTrigger
        aria-label="Rename wishlist"
        title="Rename wishlist"
        className="rounded p-1 text-indigo-700 hover:bg-indigo-50"
      >
        <Pencil size={16} />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rename wishlist</DialogTitle>
        </DialogHeader>
        <form action={submit} className="mt-2 grid gap-3">
          <label htmlFor="wishlist-name" className="text-sm">
            Wishlist name
          </label>
          <Input
            id="wishlist-name"
            name="name"
            defaultValue={name}
            required
            maxLength={191}
          />
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save name"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
