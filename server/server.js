const path = require("path");
const mongoose = require("mongoose");
// One .env at the project root configures everything. In production, real environment variables are used.
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const app = require("./src/app");
const connectDB = require("./src/config/db");

const port = process.env.PORT || 4000;
connectDB()
  .then(() => {
    const server = app.listen(port, () => console.log(`Pacely listening on :${port}`));
    const shutdown = (signal) => {
      console.log(`${signal} received, closing server...`);
      server.close(async () => {
        try { await mongoose.connection.close(); } catch { /* ignore */ }
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  })
  .catch((err) => {
    console.error("Startup failed:", err.message);
    process.exit(1);
  });
