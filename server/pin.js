import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";

const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export const digest = sha256;

export function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(String(pin), salt, 32).toString("hex")}`;
}

export const isModernHash = (h) => typeof h === "string" && h.startsWith("scrypt$");

export function verifyPin(user, pin) {
  if (!user || pin == null || pin === "") return false;
  if (isModernHash(user.pinHash)) {
    const [, salt, hash] = user.pinHash.split("$");
    return same(scryptSync(String(pin), salt, 32).toString("hex"), hash);
  }
  if (user.pinHash) return same(user.pinHash, sha256(pin));
  return user.pin != null && same(user.pin, pin);
}
