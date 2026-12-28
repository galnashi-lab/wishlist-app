import { product, productURL } from "./product";
export async function itemDetails(
  form: FormData,
  create: boolean,
  read = product,
) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const raw = field("sourceUrl");
  const url = raw ? productURL(raw) : null;
  const typed = field("name");
  const manualPrice = field("price");
  const image = field("imageUrl");
  if (!url && !typed) throw Error("Enter a product link or name");
  const meta =
    url && (!typed || (create && !manualPrice && !image))
      ? await read(url.href)
      : null;
  const price = manualPrice
    ? Number(manualPrice)
    : meta?.currency
      ? meta.price
      : null;
  return {
    name: typed || meta?.title?.trim() || url!.hostname.slice(0, 180),
    sourceUrl: url?.href ?? null,
    price,
    currency:
      price === null
        ? null
        : manualPrice
          ? field("currency").toUpperCase() || null
          : (meta?.currency ?? null),
    imageUrl: image || meta?.image || null,
  };
}
