// Zero Tide local web server. Run with: node server.js
const http = require("http");
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DATABASE_FILE = path.join(DATA_DIR, "zerotide.sqlite");

const allowedTypes = new Set([
  "participants",
  "partnership_requests",
  "sponsorship_requests",
  "contact_messages"
]);

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DATABASE_FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_submissions_type ON submissions(type);
  CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions(created_at);
`);

const insertSubmission = db.prepare(
  "INSERT INTO submissions (type, created_at, payload) VALUES (?, ?, ?)"
);

function saveSubmission(type, data) {
  if (!allowedTypes.has(type) || !data || typeof data !== "object") {
    throw new Error("Invalid submission");
  }
  insertSubmission.run(type, new Date().toISOString(), JSON.stringify(data));
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  const pathname = url.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });
    res.end();
    return;
  }

  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    fs.readFile(path.join(ROOT, "index.html"), (error, content) => {
      if (error) {
        sendJson(res, 500, { ok: false, error: "index.html unavailable" });
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache"
      });
      res.end(content);
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/submit") {
    const contentType = String(req.headers["content-type"] || "");
    if (!contentType.startsWith("application/json")) {
      sendJson(res, 415, { ok: false, error: "Content-Type must be application/json" });
      return;
    }

    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 20000) req.destroy();
    });
    req.on("end", () => {
      try {
        const submission = JSON.parse(body);
        saveSubmission(submission.type, submission.data);
        sendJson(res, 200, { ok: true });
      } catch (error) {
        console.error("Submission error:", error.message);
        sendJson(res, 400, { ok: false, error: "Invalid submission" });
      }
    });
    return;
  }

  sendJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, HOST, () => {
  console.log("ZERO TIDE ready at http://" + HOST + ":" + PORT);
});
