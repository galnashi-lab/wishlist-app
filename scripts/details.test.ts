import { test } from "node:test";
import assert from "node:assert/strict";
import { itemDetails } from "../src/lib/itemDetails";
test("link-only save, manual override, edit and fallback", async () => {
  const form = new FormData();
  form.set("sourceUrl", "https://example.org/shop");
  const meta = {
    title: "Store title",
    image: null,
    price: 22.48,
    currency: "EUR",
  };
  const read = async () => meta;
  const item = await itemDetails(form, true, read);
  assert.equal(item.name, meta.title);
  assert.equal(item.price, meta.price);
  form.set("name", "My title");
  form.set("imageUrl", "https://example.org/photo");
  assert.equal((await itemDetails(form, true, read)).price, meta.price);
  assert.equal((await itemDetails(form, true, read)).name, "My title");
  form.set("name", "");
  assert.equal((await itemDetails(form, false, read)).name, meta.title);
  assert.equal(
    (await itemDetails(form, true, async () => ({ ...meta, title: null })))
      .name,
    "example.org",
  );
});
