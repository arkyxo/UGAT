import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const nodes = [];
function fakeParam() { return { value: 0 }; }
function fakeNode() {
  const n = {
    type: "", frequency: fakeParam(), gain: fakeParam(),
    start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn(),
  };
  nodes.push(n);
  return n;
}
class FakeAudioContext {
  constructor() { this.state = "running"; this.destination = fakeNode(); }
  createOscillator() { return fakeNode(); }
  createGain() { return fakeNode(); }
  resume() { this.state = "running"; return Promise.resolve(); }
}

async function loadAlarm() {
  const m = await import("./alarm.js");
  return m;
}

beforeEach(() => {
  nodes.length = 0;
  vi.resetModules();
  vi.stubGlobal("window", { AudioContext: FakeAudioContext });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("emergency alarm", () => {
  it("stays silent until audio is unlocked, even with a pending incident", async () => {
    const { startAlarm, alarmRinging } = await loadAlarm();
    startAlarm();
    expect(alarmRinging()).toBe(false);
  });

  it("starts ringing the moment it is enabled while an incident is pending", async () => {
    const { enableAlarm, startAlarm, alarmRinging } = await loadAlarm();
    startAlarm();
    expect(alarmRinging()).toBe(false);
    expect(enableAlarm()).toBe(true);
    expect(alarmRinging()).toBe(true);
  });

  it("stops every oscillator on stop — no zombie nodes", async () => {
    const { enableAlarm, startAlarm, stopAlarm, alarmRinging } = await loadAlarm();
    enableAlarm();
    startAlarm();
    const started = nodes.filter((n) => n.start.mock.calls.length);
    stopAlarm();
    expect(alarmRinging()).toBe(false);
    for (const n of started) expect(n.stop).toHaveBeenCalled();
  });

  it("self-test does not silence a real alarm", async () => {
    vi.useFakeTimers();
    const { enableAlarm, startAlarm, testAlarm, alarmRinging } = await loadAlarm();
    enableAlarm();
    startAlarm();
    testAlarm();
    vi.advanceTimersByTime(5000);
    expect(alarmRinging()).toBe(true);
  });

  it("self-test rings briefly then stops when nothing is pending", async () => {
    vi.useFakeTimers();
    const { enableAlarm, testAlarm, alarmRinging } = await loadAlarm();
    enableAlarm();
    testAlarm(1600);
    expect(alarmRinging()).toBe(true);
    vi.advanceTimersByTime(1700);
    expect(alarmRinging()).toBe(false);
  });

  it("repeated start/stop cycles do not accumulate running nodes", async () => {
    const { enableAlarm, startAlarm, stopAlarm } = await loadAlarm();
    enableAlarm();
    for (let i = 0; i < 5; i++) { startAlarm(); stopAlarm(); }
    const running = nodes.filter((n) => n.start.mock.calls.length && !n.stop.mock.calls.length);
    expect(running).toHaveLength(0);
  });
});
