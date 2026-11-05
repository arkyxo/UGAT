import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const DIR = process.env.UGAT_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "data");

const files = new Map();

const file = (name) => path.join(DIR, `${name}.json`);

async function load(name, seed) {
  if (files.has(name)) return files.get(name);
  let state;
  try {
    state = JSON.parse(await readFile(file(name), "utf8"));
  } catch {
    state = seed ?? { nextId: 0, items: [] };
  }
  files.set(name, state);
  return state;
}

async function save(name, state) {
  await mkdir(DIR, { recursive: true });
  await writeFile(file(name), JSON.stringify(state, null, 2));
}

let queue = Promise.resolve();
const withLock = (fn) => (queue = queue.then(fn));

export function collection(name, seed) {
  return {
    async all() {
      return (await load(name, seed)).items;
    },
    async get(id) {
      return (await load(name, seed)).items.find((i) => i.id === id) ?? null;
    },
    add(item) {
      return withLock(async () => {
        const state = await load(name, seed);
        const record = { id: ++state.nextId, ...item };
        state.items.push(record);
        await save(name, state);
        return record;
      });
    },
    update(id, patch) {
      return withLock(async () => {
        const state = await load(name, seed);
        const item = state.items.find((i) => i.id === id);
        if (!item) return null;
        Object.assign(item, typeof patch === "function" ? patch(item) : patch);
        await save(name, state);
        return item;
      });
    },
    mutate(id, fn) {
      return withLock(async () => {
        const state = await load(name, seed);
        const item = state.items.find((i) => i.id === id);
        if (!item) return { error: "not_found" };
        const out = fn(item);
        if (out.error) return out;
        Object.assign(item, out.patch);
        await save(name, state);
        return { item };
      });
    },
    remove(id) {
      return withLock(async () => {
        const state = await load(name, seed);
        const before = state.items.length;
        state.items = state.items.filter((i) => i.id !== id);
        if (state.items.length !== before) await save(name, state);
        return state.items.length !== before;
      });
    },
    ensure() {
      return withLock(async () => {
        const state = await load(name, seed);
        await save(name, state);
        return state;
      });
    },
  };
}

const now = () => new Date().toISOString();

export const audit = collection("audit", { nextId: 0, items: [] });

export function auditEvent(kind, actor, subject, detail = {}) {
  return audit.add({ at: now(), kind, actor, subject, detail });
}
