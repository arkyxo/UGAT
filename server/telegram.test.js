import { describe, it, expect } from "vitest";
import { parseMessage } from "./telegram.js";

describe("parseMessage", () => {
  it("parses name, location and problem text in one message", () => {
    expect(parseMessage("Name: Juan\nLocation: Mabini St.\nBaha ulit, hanggang tuhod"))
      .toEqual({ name: "Juan", location: "Mabini St.", problem: "Baha ulit, hanggang tuhod" });
  });

  it("treats '-' or empty name as deliberately skipped", () => {
    expect(parseMessage("Name: -\nLocation: Sitio 3\nWalang ilaw").name).toBeNull();
    expect(parseMessage("Name:\nLocation: Sitio 3\nWalang ilaw").name).toBeNull();
  });

  it("leaves name undefined when the label is absent", () => {
    expect(parseMessage("Location: Rizal Ave.\nPatay ang ilaw").name).toBeUndefined();
  });

  it("joins unlabeled lines into the problem", () => {
    const r = parseMessage("Location: Purok 5\nTambak na basura\nhindi nahahakot simula isang linggo");
    expect(r.problem).toBe("Tambak na basura hindi nahahakot simula isang linggo");
  });
});
