require("dotenv").config();
const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { User } = require("./models");
const { sameSiteOnly } = require("./auth");
const { validUsername } = require("./util");

for (const k of ["MONGODB_URI", "JWT_SECRET"])
  if (!process.env[k]) {
    console.error(`Missing environment variable ${k}.`);
    process.exit(1);
  }

if (process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be at least 32 characters.");
  process.exit(1);
}

const app = express();
app.set("trust proxy", 1); // Render sits behind a proxy
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
      },
    },
  }),
);

app.use(express.json({ limit: "300kb" }));
app.use(cookieParser());
app.get("/healthz", (req, res) =>
  res.json({ ok: mongoose.connection.readyState === 1 }),
);

app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  },
  sameSiteOnly,
  require("./routes"),
);

app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

const dist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  app.get("*", (req, res) =>
    res.status(503).send("The screens have not been built yet. Run: npm run build"),
  );
}

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || (err.type === "entity.parse.failed" ? 400 : 500);

  if (status >= 500)
    console.error(err);

  const message = err.type === 'entity.parse.failed' ? 'The request could not be read. Refresh the page and try again.'
    : err.type === 'entity.too.large' ? 'That is too much data to send at once.'
    : err.expose === false || status >= 500 ? 'Something went wrong on the server. Try again.' : err.message;

  res.status(status >= 400 && status < 600 ? status : 500)
      .json({ error: message });
});

async function ensureAdmin() {
  if ((await User.estimatedDocumentCount()) > 0)
    return;
  const { ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  const username = String(ADMIN_USERNAME || "").toLowerCase();

  if (!validUsername(username) || String(ADMIN_PASSWORD || "").length < 8) {
    console.error("No users exist yet. Set ADMIN_USERNAME and ADMIN_PASSWORD (8+ characters) to create the first administrator, then restart.");
    return;
  }

  await User.create({
    username,
    name: ADMIN_NAME || "Administrator",
    role: "admin",
    mustChange: false,
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10),
  });

  console.log(`First administrator "${username}" created. Remove ADMIN_PASSWORD from the environment now.`);
}

mongoose.connect(process.env.MONGODB_URI).then(async () => {
    await ensureAdmin();
    const port = process.env.PORT || 4000;
    app.listen(port, () =>
      console.log(`Team Hours is running on port ${port}`),
    );
  })
  .catch((e) => {
    console.error("Could not connect to MongoDB:", e.message);
    process.exit(1);
  });
