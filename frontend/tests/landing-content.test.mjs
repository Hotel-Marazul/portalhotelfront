import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import * as content from "../src/components/landing/landing-content.ts";

test("every landing photo exists under /hotel and has alt text", () => {
  const photos = [...content.LEISURE_PHOTOS, ...content.ACCOMMODATIONS.flatMap(room => room.photos)];
  const images = [...Object.values(content.HOTEL_IMAGES), ...photos.map(photo => photo.src)];
  for (const image of images) {
    assert.match(image ?? "", /^\/hotel\/(tratadas|site)\//);
    assert.ok(existsSync(new URL(`../public${image}`, import.meta.url)), image);
  }
  for (const photo of photos) assert.ok(photo.alt?.trim(), photo.src);
});

test("each room category has its own photo gallery", () => {
  for (const room of content.ACCOMMODATIONS) {
    assert.ok(room.photos.length > 0, room.name);
    assert.equal(new Set(room.photos.map(photo => photo.src)).size, room.photos.length, room.name);
  }
});

test("the breakfast section has a direct navigation entry", () => {
  assert.ok(content.LANDING_NAVIGATION.some(item => item.href === "#cafe-da-manha"));
});

test("room enquiries preserve the selected category without creating a booking", () => {
  for (const room of content.ACCOMMODATIONS) {
    const url = new URL(content.getRoomReservationUrl(room.name));
    assert.equal(url.origin, "https://wa.me");
    assert.equal(url.pathname, "/5551982180262");
    assert.ok(url.searchParams.get("text").includes(room.name));
  }
});
