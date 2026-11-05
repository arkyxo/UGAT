const MAX_BUFFER = 500;
const clients = new Map();
const buffer = [];
let seq = 0;

const now = () => new Date().toISOString();

export function publish(audience, type, data) {
  const evt = { id: ++seq, audience, type, data, at: now() };
  buffer.push(evt);
  if (buffer.length > MAX_BUFFER) buffer.splice(0, buffer.length - MAX_BUFFER);
  const targets = new Set([...(clients.get(audience) ?? []), ...(clients.get("all") ?? [])]);
  const frame = `id: ${evt.id}\nevent: ${type}\ndata: ${JSON.stringify(evt)}\n\n`;
  for (const res of targets) {
    try { res.write(frame); } catch { }
  }
  return evt;
}

export function subscribe(req, res, audience) {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  res.write(`: connected ${now()}\n\n`);
  res.write(`event: hello\ndata: ${JSON.stringify({ seq })}\n\n`);

  const raw = req.headers["last-event-id"] ?? req.query.lastId;
  const lastId = Number(raw);
  if (raw !== undefined && raw !== "" && Number.isFinite(lastId)) {
    for (const evt of buffer) {
      if (evt.id > lastId && (audience === "all" || evt.audience === audience)) {
        res.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
      }
    }
  }

  if (!clients.has(audience)) clients.set(audience, new Set());
  clients.get(audience).add(res);
  const beat = setInterval(() => { try { res.write(`: ping ${now()}\n\n`); } catch {} }, 25000);
  req.on("close", () => {
    clearInterval(beat);
    clients.get(audience)?.delete(res);
  });
}

export const clientCount = (audience) => clients.get(audience)?.size ?? 0;
