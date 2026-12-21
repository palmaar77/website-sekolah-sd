// server.js - Startup script untuk cPanel Phusion Passenger (Zenhosta)
const dns = require("dns");
const net = require("net");
const fs = require("fs");
const path = require("path");
const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");

// Paksa prioritas IPv4 agar Node.js 20 di shared hosting tidak terkena ETIMEDOUT pada IPv6
if (typeof dns.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder("ipv4first");
}
if (typeof net.setDefaultAutoSelectFamily === "function") {
  net.setDefaultAutoSelectFamily(false);
}

// Paksa direktori kerja selalu di folder aplikasi ini
process.chdir(__dirname);

// Pastikan variabel .env terpasang sebelum Next.js / Prisma melakukan inisialisasi
(function loadLocalEnvFile() {
  try {
    const envPath = path.join(__dirname, ".env");
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Abaikan bila gagal membaca .env lokal dan andalkan environment server
  }
})();

const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10) || 3000;

const app = next({
  dev: false,
  dir: __dirname,
  hostname,
  port,
});
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const server = createServer(async (req, res) => {
      try {
        const parsedUrl = parse(req.url || "/", true);
        if (parsedUrl.pathname === "/api/health-check") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              status: "ok",
              timestamp: new Date().toISOString(),
            })
          );
          return;
        }
        await handle(req, res, parsedUrl);
      } catch (err) {
        console.error("Error handling request:", req.url, err);
        res.statusCode = 500;
        res.end("Internal Server Error");
      }
    });

    server
      .once("error", (err) => {
        console.error("Server error:", err);
        process.exit(1);
      })
      .listen(port, () => {
        console.log(`> Server Next.js aktif di port ${port}`);
      });
  })
  .catch((err) => {
    console.error("Gagal memulai Next.js server:", err);
    process.exit(1);
  });
