import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const DIR = process.env.UGAT_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const FILE = path.join(DIR, "inbox.json");

async function load() {
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch {
    return { nextId: 0, lastUpdateId: 0, items: [] };
  }
}

async function save(state) {
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE, JSON.stringify(state, null, 2));
}

let queue = Promise.resolve();
const withLock = (fn) => (queue = queue.then(fn));

export const inboxItems = () => load().then((s) => s.items);

export function addItem(item) {
  return withLock(async () => {
    const state = await load();
    const record = { id: ++state.nextId, resolvedAt: null, ...item };
    state.items.push(record);
    await save(state);
    return record;
  });
}

export function updateItem(id, patch) {
  return withLock(async () => {
    const state = await load();
    const item = state.items.find((i) => i.id === id);
    if (!item) return null;
    Object.assign(item, typeof patch === "function" ? patch(item) : patch);
    await save(state);
    return item;
  });
}

export const findItem = (id) => load().then((s) => s.items.find((i) => i.id === id) ?? null);

export function markResolved(id) {
  return withLock(async () => {
    const state = await load();
    const item = state.items.find((i) => i.id === id);
    if (!item) return null;
    item.resolvedAt = new Date().toISOString();
    await save(state);
    return item;
  });
}

export function setConfirmed(id, confirmed) {
  return withLock(async () => {
    const state = await load();
    const item = state.items.find((i) => i.id === id);
    if (!item) return null;
    item.confirmedAt = confirmed ? new Date().toISOString() : null;
    await save(state);
    return item;
  });
}

export function clearItems() {
  return withLock(async () => {
    const state = await load();
    const removed = state.items.length;
    state.items = [];
    await save(state);
    return removed;
  });
}

export const lastUpdateId = () => load().then((s) => s.lastUpdateId || 0);

export function setLastUpdateId(v) {
  return withLock(async () => {
    const state = await load();
    state.lastUpdateId = v;
    await save(state);
  });
}