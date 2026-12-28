"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteItem } from "@/actions/wishlist";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export default function DeleteItemButton({
  item,
  wishlistId,
}: {
  item: { id: string; name: string };
  wishlistId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function confirmDelete() {
    setPending(true);
    setError(false);
    try {
      await deleteItem(item.id, wishlistId);
      setOpen(false);
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setError(false);
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={<Button variant="ghost" size="icon" />}
        aria-label={`Delete ${item.name}`}
        title="Delete item"
        className="text-slate-500 hover:bg-red-50 hover:text-red-700"
      >
        <Trash2 aria-hidden="true" />
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete item?</DialogTitle>
          <DialogDescription className="break-words">
            “{item.name}” will be permanently removed from this wishlist.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            Couldn’t delete this item. Try again.
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={confirmDelete}
          >
            {pending ? "Deleting…" : "Delete item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
