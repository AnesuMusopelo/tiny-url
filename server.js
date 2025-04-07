// Tiny URL Shortener — Express + lowdb (JSON file DB)
// Start:  npm install  &&  npm start
// Create: POST /new?url=https://example.com[&slug=my-custom]
// Visit:  GET  /:id

import express from "express";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import { nanoid } from "nanoid";

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL; // optional; else we infer from request
app.use(express.json());

// --- DB setup (JSON file) ---
const adapter = new JSONFile("db.json");
const db = new Low(adapter, { urls: [] });
await db.read();
db.data ||= { urls: [] };

// --- helpers ---
const isHttpUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};
const find = (id) => db.data.urls.find((x) => x.id === id);

// --- routes ---

// Health
app.get("/health", (_req, res) => res.json({ ok: true }));

// Create short URL
// Accepts: query (?url=...&slug=...) OR JSON body {url, slug}
app.post("/new", async (req, res) => {
  const u = req.query.url || req.body?.url;
  const desired = (req.query.slug || req.body?.slug || "").trim();

  if (!u || !isHttpUrl(u)) {
    return res
      .status(400)
      .json({ error: "Provide a valid http(s) URL via ?url= or JSON body" });
  }

  let id = desired || nanoid(7);
  if (desired) {
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(desired)) {
      return res
        .status(400)
        .json({ error: "slug must be 3-32 chars: A–Z a–z 0–9 _ -" });
    }
    if (find(desired))
      return res.status(409).json({ error: "slug already taken" });
  } else {
    // ensure random id is unique (very unlikely to clash)
    while (find(id)) id = nanoid(7);
  }

  const normalized = new URL(u).toString();
  const createdAt = new Date().toISOString();

  db.data.urls.push({ id, url: normalized, createdAt, hits: 0 });
  await db.write();

  const origin = BASE_URL || req.protocol + "://" + req.get("host");
  res.json({ id, url: normalized, short: `${origin}/${id}`, createdAt });
});

// Redirect
app.get("/:id", async (req, res) => {
  const row = find(req.params.id);
  if (!row) return res.status(404).send("Not found");
  row.hits = (row.hits || 0) + 1;
  await db.write();
  // 302 = temporary; use 301 if you want permanent
  res.redirect(302, row.url);
});

// (Optional) tiny list page for quick inspection
app.get("/", (_req, res) => {
  const list = db.data.urls.map(({ id, url, hits, createdAt }) => ({
    id,
    url,
    hits,
    createdAt,
  }));
  res.type("html").send(`
    <style>body{font-family:system-ui;margin:2rem} table{border-collapse:collapse} td,th{border:1px solid #ddd;padding:.5rem}</style>
    <h1>tiny-url</h1>
    <p>POST <code>/new?url=&lt;https://&gt;</code> to create a short link.</p>
    <table><tr><th>ID</th><th>URL</th><th>Hits</th><th>Created</th></tr>
    ${list
      .map(
        (r) =>
          `<tr><td><a href="/${r.id}">${r.id}</a></td><td>${r.url}</td><td>${
            r.hits ?? 0
          }</td><td>${r.createdAt}</td></tr>`
      )
      .join("")}
    </table>
  `);
});

app.listen(PORT, () => {
  console.log(`tiny-url listening on http://localhost:${PORT}`);
});
