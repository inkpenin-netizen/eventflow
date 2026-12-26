// Server-side only. Never embed the connector key in browser JavaScript.
import { randomUUID } from "node:crypto";
export function eventFlowClient({ origin, event, key }) {
  const base = new URL(origin);
  if (
    base.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(base.hostname)
  )
    throw new Error("Use an HTTPS origin.");
  if (!event || !key) throw new Error("Set event and key.");
  async function send(route, input, idempotencyKey = randomUUID()) {
    const response = await fetch(new URL("/api/v1/" + route, base), {
      method: input ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + key,
        "X-Event-ID": event,
        "Idempotency-Key": idempotencyKey,
        "Content-Type": "application/json",
      },
      body: input && JSON.stringify(input),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(data.error), { status: response.status });
    return data;
  }
  return {
    session: () => send("session"),
    form: async () => (await send("state")).event,
    ticket: (code) => send("ticket", { code }),
    validate: (code, visitor) => send("validate", { code, visitor }),
    walkIn: (input, requestId) => send("walk-in", input, requestId),
    assign: (input, requestId) => send("assign", input, requestId),
    history: (page = 0) => send("history?page=" + Number(page)),
  };
}
