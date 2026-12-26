const hex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");

export function json(data, status = 200) {
  return Response.json(data, {status, headers: {"Cache-Control": "no-store"}});
}

function identity(request) {
  const id = request.headers.get("oai-authenticated-user-id");
  const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  let name = request.headers.get("oai-authenticated-user-full-name");
  if (!id || !email) return null;
  if (name && request.headers.get("oai-authenticated-user-full-name-encoding") === "percent-encoded-utf-8") {
    try { name = decodeURIComponent(name); } catch { name = undefined; }
  }
  return {id, email, name: name || email.split("@")[0]};
}

export async function getActor(request, env) {
  const user = identity(request);
  if (!user) return null;
  if (env.EVENTFLOW_OWNER_EMAIL?.trim().toLowerCase() === user.email) {
    return {...user, role: "owner", events: []};
  }
  const staff = await env.DB.prepare(
    "SELECT id, name, role, events FROM eventflow_staff WHERE user_id = ? AND active = 1"
  ).bind(user.id).first();
  return staff ? {
    id: user.id,
    staffId: staff.id,
    name: staff.name,
    email: user.email,
    role: staff.role,
    events: JSON.parse(staff.events)
  } : null;
}

async function hashCode(code) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));
}

function staffRecord(row, eventSlugs = new Map()) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    events: JSON.parse(row.events).map(id => eventSlugs.get(id) || id),
    createdAt: row.created_at,
    active: Boolean(row.active),
    claimed: Boolean(row.user_id)
  };
}

export async function handleAuth(request, env, actor, pathname) {
  const method = request.method;
  if (pathname === "/api/session" && method === "GET") {
    return json({actor, authenticated: Boolean(identity(request))});
  }
  if (pathname === "/api/logout" && method === "POST") {
    return json({url: "/signout-with-chatgpt?return_to=%2F"});
  }
  if (pathname === "/api/join" && method === "POST") {
    const user = identity(request);
    if (!user) return json({error: "Sign in with ChatGPT to accept this invitation."}, 401);
    if (actor) return json({error: "This account already has access to EventFlow."}, 409);
    const body = await request.json().catch(() => ({}));
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (!/^[a-f0-9]{48}$/.test(code)) return json({error: "This invitation is invalid."}, 400);
    const now = new Date().toISOString();
    let result;
    try {
      result = await env.DB.prepare(
        "UPDATE eventflow_staff SET user_id = ?, invite_hash = NULL, claimed_at = ? WHERE invite_hash = ? AND invite_expires_at > ? AND active = 1 AND user_id IS NULL"
      ).bind(user.id, now, await hashCode(code), now).run();
    } catch (error) {
      if (/unique/i.test(String(error))) return json({error: "This account already has an EventFlow staff assignment."}, 409);
      throw error;
    }
    if (!result.meta.changes) return json({error: "This invitation is invalid, expired, or has already been used."}, 400);
    return json({actor: await getActor(request, env)});
  }
  if (!pathname.startsWith("/api/staff")) return null;
  if (actor?.role !== "owner") return json({error: "Only the platform owner can manage staff."}, 403);
  if (pathname === "/api/staff" && method === "GET") {
    const [staff, events] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM eventflow_staff ORDER BY created_at DESC LIMIT 500"),
      env.DB.prepare("SELECT id, slug FROM events")
    ]);
    const eventSlugs = new Map(events.results.map(event => [event.id, event.slug]));
    return json({staff: staff.results.map(row => staffRecord(row, eventSlugs))});
  }
  if (pathname === "/api/staff" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const role = body?.role;
    const events = Array.isArray(body?.events) ? [...new Set(body.events)] : [];
    const validEvents = events.length >= 1 && events.length <= 50 && events.every(
      slug => typeof slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 80
    );
    if (!name || name.length > 120 || !["event_admin", "desk"].includes(role) || !validEvents) {
      return json({error: "Enter a staff name, a role and at least one valid event."}, 400);
    }
    const currentEvents = await env.DB.prepare(
      "SELECT id, slug FROM events WHERE slug IN (" + events.map(() => "?").join(",") + ")"
    ).bind(...events).all();
    if (currentEvents.results.length !== events.length) return json({error: "One or more assigned events no longer exist."}, 400);
    const code = hex(crypto.getRandomValues(new Uint8Array(24)));
    const staff = {
      id: crypto.randomUUID(),
      name,
      role,
      events: JSON.stringify(currentEvents.results.map(event => event.id)),
      active: 1,
      created_at: new Date().toISOString()
    };
    const expires = new Date(Date.now() + 7 * 86400000).toISOString();
    await env.DB.prepare(
      "INSERT INTO eventflow_staff (id, name, role, events, invite_hash, invite_expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(staff.id, name, role, staff.events, await hashCode(code), expires, staff.created_at).run();
    const eventSlugs = new Map(currentEvents.results.map(event => [event.id, event.slug]));
    return json({staff: staffRecord(staff, eventSlugs), code, expiresAt: expires}, 201);
  }
  const staffId = pathname.match(/^\/api\/staff\/([a-f0-9-]{36})$/)?.[1];
  if (staffId && method === "DELETE") {
    const result = await env.DB.prepare(
      "UPDATE eventflow_staff SET active = 0, invite_hash = NULL, user_id = NULL, revoked_at = ? WHERE id = ? AND active = 1"
    ).bind(new Date().toISOString(), staffId).run();
    return result.meta.changes ? json({ok: true}) : json({error: "Staff access was not found."}, 404);
  }
  return json({error: "Staff endpoint not found."}, 404);
}
