import { describe, it, expect } from "vitest";
import { publish, subscribe } from "./events.js";

const client = (audience, lastId = 0, hello = []) => {
  const frames = [];
  const res = {
    writeHead() {},
    write: (s) => {
      if (s.startsWith("id:")) frames.push(JSON.parse(s.split("data: ")[1]));
      if (s.startsWith("event: hello")) hello.push(JSON.parse(s.split("data: ")[1]));
    },
  };
  const req = { headers: lastId === null ? {} : { "last-event-id": String(lastId) }, query: {}, on() {} };
  subscribe(req, res, audience);
  return frames;
};

describe("live event feed", () => {
  it("delivers each published event once to the all-events feed", () => {
    const all = client("all", 1e9);
    const ops = client("operators", 1e9);
    publish("operators", "incident.new", { incident: { id: 1 } });
    publish("station:1", "incident.dispatched", { incident: { id: 1 } });
    expect(all.map((e) => e.type)).toEqual(["incident.new", "incident.dispatched"]);
    expect(ops.map((e) => e.type)).toEqual(["incident.new"]);
  });
  it("replays only a subscriber's own audience after reconnecting", () => {
    publish("operators", "incident.update", { incident: { id: 2 } });
    publish("dept:sanitation", "escalation.new", { escalation: { id: 3 } });
    const st = client("station:9");
    const dept = client("dept:sanitation");
    expect(st).toEqual([]);
    expect(dept.every((e) => e.audience === "dept:sanitation")).toBe(true);
    expect(client("all").length).toBeGreaterThanOrEqual(4);
  });
  it("replays nothing on a first connection and tells the client the current position", () => {
    publish("operators", "incident.new", { incident: { id: 4 } });
    const hello = [];
    const fresh = client("operators", null, hello);
    expect(fresh).toEqual([]);
    expect(hello[0].seq).toBeGreaterThan(0);
  });
  it("replays only the events missed while disconnected, once each", () => {
    const hello = [];
    client("operators", null, hello);
    const seen = hello[0].seq;
    publish("operators", "incident.update", { incident: { id: 5 } });
    publish("station:2", "incident.dispatched", { incident: { id: 5 } });
    const back = client("operators", seen);
    expect(back.map((e) => [e.type, e.data.incident.id])).toEqual([["incident.update", 5]]);
    const adminBack = client("all", seen);
    expect(adminBack.map((e) => e.type)).toEqual(["incident.update", "incident.dispatched"]);
  });
});
