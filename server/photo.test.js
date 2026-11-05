import { describe, it, expect } from "vitest";
import crypto from "crypto";
import jpeg from "jpeg-js";
import { verifyInitData, dHash, hamming, findDuplicate, distanceMeters, createCapture, checkCapture, inspectJpeg, shrinkJpeg, parsePhotoCheck, CAPTURE_TTL_MS } from "./photo.js";

const BOT = "123456:TEST-token";

function signInitData(fields, token = BOT) {
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const hash = crypto.createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

function image(width, height, fn) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const v = fn(x, y), i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width, height, data };
}

describe("verifyInitData", () => {
  const now = 1_800_000_000;
  const fields = { auth_date: String(now - 60), query_id: "AAE", user: JSON.stringify({ id: 42, first_name: "Juan" }) };

  it("accepts data signed with the bot token and returns the user", () => {
    expect(verifyInitData(signInitData(fields), BOT, 3600, now)).toMatchObject({ id: 42 });
  });

  it("rejects a forged or tampered signature", () => {
    expect(verifyInitData(signInitData(fields, "999:other"), BOT, 3600, now)).toBeNull();
    const tampered = signInitData(fields).replace("%22id%22%3A42", "%22id%22%3A43");
    expect(verifyInitData(tampered, BOT, 3600, now)).toBeNull();
  });

  it("rejects stale data and missing data", () => {
    expect(verifyInitData(signInitData({ ...fields, auth_date: String(now - 7200) }), BOT, 3600, now)).toBeNull();
    expect(verifyInitData("", BOT)).toBeNull();
  });
});

describe("capture links", () => {
  it("are single use and expire", () => {
    const t = createCapture({ itemId: 1, userId: 42, chatId: 42, now: 0 });
    expect(checkCapture(t, 1000).capture.itemId).toBe(1);
    expect(checkCapture(t, CAPTURE_TTL_MS + 1).error).toBe("expired");
    checkCapture(t, 1000).capture.used = true;
    expect(checkCapture(t, 1000).error).toBe("already_used");
    expect(checkCapture("nope").error).toBe("unknown_link");
  });
});

describe("duplicate detection", () => {
  const scene = (w, h) => image(w, h, (x, y) => Math.round(127 + 120 * Math.sin((x / w) * 7) * Math.cos((y / h) * 5)));

  it("gives the same hash for a resized copy and a different hash for another scene", () => {
    const a = dHash(scene(320, 240)), b = dHash(scene(160, 120));
    const other = dHash(image(320, 240, (x) => (x * 255) / 320));
    expect(hamming(a, b)).toBeLessThanOrEqual(4);
    expect(hamming(a, other)).toBeGreaterThan(10);
  });

  it("finds the closest earlier photo and ignores the report itself", () => {
    const h = dHash(scene(320, 240));
    const items = [{ id: 1, photo: { dhash: h, sha256: "x" } }, { id: 2, photo: { dhash: h, sha256: "y" } }];
    expect(findDuplicate({ dhash: h, sha256: "y" }, items, 2)).toEqual({ id: 1, distance: 0 });
    expect(findDuplicate({ dhash: "ffffffffffffffff", sha256: "z" }, [{ id: 1, photo: { dhash: "0000000000000000" } }], 2)).toBeNull();
  });
});

describe("inspectJpeg", () => {
  it("accepts a real JPEG and rejects other bytes", () => {
    const buf = Buffer.from(jpeg.encode(image(200, 150, (x, y) => (x ^ y) & 255), 80).data);
    expect(inspectJpeg(buf).info).toMatchObject({ width: 200, height: 150 });
    expect(() => inspectJpeg(Buffer.alloc(5000, 1))).toThrow("not_jpeg");
  });
});

describe("shrinkJpeg", () => {
  it("makes a smaller copy for the AI check", () => {
    const big = image(1600, 900, (x, y) => (x + y) & 255);
    const small = shrinkJpeg(big, 768);
    expect(inspectJpeg(small).info).toMatchObject({ width: 768, height: 432 });
  });
});

describe("helpers", () => {
  it("measures distance in meters", () => {
    expect(distanceMeters({ lat: 14.5995, lng: 120.9842 }, { lat: 14.6005, lng: 120.9842 })).toBeCloseTo(111, -1);
  });

  it("parses the AI photo check and defaults odd values to unclear", () => {
    expect(parsePhotoCheck('```json\n{"matches":"yes","screen":"maybe","note":"flooded street"}\n```'))
      .toEqual({ status: "done", matches: "yes", screen: "unclear", generated: "unclear", note: "flooded street" });
  });
});
