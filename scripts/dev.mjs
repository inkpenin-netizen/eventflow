import {createServer} from "node:http";
import {mkdir, readFile} from "node:fs/promises";
import {Readable} from "node:stream";
import {createWorker} from "../src/worker.js";
import {browserModules, discoverAssets, typeFor} from "./assets.mjs";
import {createDatabase} from "./sqlite.mjs";

await mkdir(".local", {recursive: true});
const DB = await createDatabase(".local/eventflow.sqlite");
const env = {DB, EVENTFLOW_OWNER_EMAIL: "organizer@eventflow.test"};
const assets = await discoverAssets();
assets["/index.html"] = "src/app.html";
for (const module of browserModules) {
  for (const extension of ["js", "css"]) assets["/assets/" + module + "." + extension] = "src/" + module + "." + extension;
}
const worker = createWorker(async pathname => {
  if (!Object.hasOwn(assets, pathname)) return null;
  try { return {type: typeFor(pathname), body: await readFile(assets[pathname])}; }
  catch (error) { if (error.code !== "ENOENT") throw error; return null; }
});
const flags = process.argv.slice(2);
const value = (flag, fallback) => flags.includes(flag) ? flags[flags.indexOf(flag) + 1] : fallback;
const port = Number(value("--port", "4173"));
const host = value("--host", "127.0.0.1");

createServer(async (req, res) => {
  try {
    const headers = new Headers(req.headers);
    for (const key of [...headers.keys()]) if (key.startsWith("oai-authenticated-user-")) headers.delete(key);
    if (headers.get("x-eventflow-preview-visitor") !== "1") {
      headers.set("oai-authenticated-user-id", "eventflow-local-owner");
      headers.set("oai-authenticated-user-email", env.EVENTFLOW_OWNER_EMAIL);
      headers.set("oai-authenticated-user-full-name", "Expo Organizer");
    }
    const protocol = headers.get("origin")?.startsWith("https:") ? "https" : "http";
    const options = {method: req.method, headers};
    if (!["GET", "HEAD"].includes(req.method)) Object.assign(options, {body: Readable.toWeb(req), duplex: "half"});
    const response = await worker.fetch(new Request(protocol + "://" + req.headers.host + req.url, options), env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  } catch (error) {
    console.error(error);
    res.writeHead(500).end("EventFlow preview failed");
  }
}).listen(port, host, () => console.log("EventFlow preview listening on " + host + ":" + port));
