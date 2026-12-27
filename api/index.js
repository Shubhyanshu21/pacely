// Vercel Serverless entry point: connects to MongoDB (cached across warm invocations)
// and forwards all /api/* requests to the existing Express application.
const connectDB = require("../server/src/config/db");
const app = require("../server/src/app");

module.exports = async (req, res) => {
  try {
    // Allow liveness check to answer immediately even before DB warms up.
    if (req.url && req.url.split("?")[0] === "/api/health") {
      return app(req, res);
    }
    await connectDB();
    return app(req, res);
  } catch (err) {
    console.error("Serverless startup error:", err.message);
    return res.status(500).json({ error: "Database connection failed. Check MONGODB_URI and JWT_SECRET." });
  }
};
