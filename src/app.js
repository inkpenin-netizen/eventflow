const root = document.querySelector("#app");
const seedEvent = "/register/genz-agri-expo-2027";
const currentPath = location.pathname + location.search;
const signIn = "/signin-with-chatgpt?return_to=" + encodeURIComponent(currentPath);

function gate(title, message, controls = "") {
  root.innerHTML = `
    <main class="ef-gate">
      <section class="ef-gate-main">
        <a class="ef-gate-wordmark" href="/"><img src="/assets/eventflow.svg" alt="">EventFlow</a>
        <div class="ef-gate-content"><h1>${title}</h1><p>${message}</p>${controls}</div>
        <div class="ef-gate-foot"><a href="${seedEvent}">Erode GenZ Agri Expo visitor registration</a></div>
      </section>
      <aside class="ef-gate-art">
        <img src="/assets/expo-logo.webp" alt="Erode GenZ Agri Expo 2027">
        <h2>Growing a better tomorrow.</h2>
        <p>31 Dec 2026 – 3 Jan 2027 · Texvalley, Erode</p>
      </aside>
    </main>`;
}

async function start() {
  const [, route, key] = location.pathname.split("/");
  if (route === "register" || route === "pass") {
    if (!key) return gate("Page unavailable", "Open the complete registration or pass link provided by your event organizer.");
    const {renderVisitor} = await import("/assets/visitor.js");
    return renderVisitor(root, route === "register" ? decodeURIComponent(key) : null, route === "pass" ? decodeURIComponent(key) : null);
  }
  if (route && route !== "portal" && route !== "desk" && route !== "join") {
    return gate("Page unavailable", "Check your link or open the event registration page below.");
  }
  const result = await fetch("/api/session", {cache: "no-store"});
  if (!result.ok) throw new Error("Unable to read session");
  const {actor, authenticated} = await result.json();

  if (route === "join") {
    if (actor) {
      gate("You have access", "This account already has an EventFlow role.", '<a class="ef-gate-button" href="/">Open EventFlow</a>');
      return;
    }
    if (!authenticated) {
      gate("Join your event team", "Sign in to accept your EventFlow invitation.", `<a class="ef-gate-button" href="${signIn}" target="_top">Continue with ChatGPT</a>`);
      return;
    }
    gate("Accept invitation", "Accept your staff assignment to access the events shared with you.", '<button class="ef-gate-button" id="ef-accept">Accept invitation</button>');
    document.querySelector("#ef-accept").addEventListener("click", async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const response = await fetch("/api/join", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({code: new URLSearchParams(location.search).get("code")})});
        if (response.ok) return location.replace("/");
        const body = await response.json();
        root.querySelector(".ef-gate-content p").textContent = body.error || "The invitation could not be accepted.";
      } catch {
        root.querySelector(".ef-gate-content p").textContent = "Unable to connect. Try again in a moment.";
      } finally {
        button.disabled = false;
      }
    });
    return;
  }

  if (!actor) {
    if (authenticated) {
      return gate("Team access required", "Your account needs an EventFlow invitation from the organizer.", '<a class="ef-gate-button" href="/signout-with-chatgpt?return_to=%2F" target="_top">Switch account</a>');
    }
    return gate("Welcome to EventFlow", "Sign in to manage registrations, issue visitor passes, or run an event check-in desk.", `<a class="ef-gate-button" href="${signIn}" target="_top">Sign in with ChatGPT</a>`);
  }
  if (route === "desk") {
    const {renderDesk} = await import("/assets/desk.js");
    return renderDesk(root, decodeURIComponent(key || ""), actor);
  }
  if (actor.role === "desk") {
    const events = await fetch("/api/events").then(res => res.json());
    const assigned = events.events || [];
    if (assigned.length === 1) return location.replace("/desk/" + encodeURIComponent(assigned[0].slug));
    gate("Choose an event", "Open an assigned event to verify visitor passes.");
    const content = root.querySelector(".ef-gate-content");
    for (const event of assigned) {
      const link = document.createElement("a");
      link.className = "ef-gate-button";
      link.href = "/desk/" + encodeURIComponent(event.slug);
      link.textContent = event.name;
      content.append(link);
    }
    return;
  }
  const {renderAdmin} = await import("/assets/admin.js");
  return renderAdmin(root, actor);
}

start().catch(error => {
  console.error(error);
  gate("EventFlow is unavailable", "Refresh the page in a moment to reconnect.", '<a class="ef-gate-button" href="/">Open EventFlow</a>');
});
