import { test } from "node:test";
import assert from "node:assert/strict";
import { productURL, publicIP, extract } from "../src/lib/product";
import { compare } from "../src/lib/watch";
test("public HTTPS only", () => {
  for (const url of [
    "file:///etc",
    "http://example.org",
    "https://example.org:22",
    "https://a:b@example.com",
  ])
    assert.throws(() => productURL(url));
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "::ffff:192.168.1.2",
  ])
    assert.equal(publicIP(ip), false);
  assert.ok(publicIP("1.1.1.1"));
});
test("read structured offer and photo", () => {
  const item = extract(
    '<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Camera","image":["/photo"],"offers":{"price":"49.95","priceCurrency":"eur"}}]}</script>',
    new URL("https://example.com"),
  );
  assert.equal(item.title, "Camera");
  assert.equal(item.image, "https://example.com/photo");
  assert.equal(item.price, 49.95);
  assert.equal(item.currency, "EUR");
});
test("reads price and currency from a single Offer in HTML", () => {
  const item = extract(
    '<div itemprop="offers" itemtype="https://schema.org/Offer" itemscope><meta itemprop="priceCurrency" content="ILS"><span itemprop="price" content="239.90">₪239.90</span></div>',
    new URL("https://example.com"),
  );
  assert.equal(item.price, 239.9);
  assert.equal(item.currency, "ILS");
});
test("price alerts require comparable observations", () => {
  const item = { price: 15, currency: "ILS" };
  for (const price of [12, 18])
    assert.ok(compare(item, { ...item, price })?.changed);
  assert.equal(compare(item, item)?.changed, false);
  assert.equal(compare({ price: null, currency: null }, item)?.changed, false);
  assert.equal(compare(item, { price: 12, currency: "USD" }), null);
  assert.equal(compare(item, { price: null, currency: "ILS" }), null);
});
