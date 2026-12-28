const mongoose = require("mongoose");

let cachedPromise = null;

module.exports = async function connectDB() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
  if (!/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI))
    throw new Error("MONGODB_URI must start with mongodb:// or mongodb+srv://");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
    throw new Error("JWT_SECRET must be set and at least 32 characters long");

  // Reuse existing connection across warm serverless invocations (Vercel) and restarts.
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!cachedPromise) {
    mongoose.set("strictQuery", true);
    cachedPromise = mongoose
      .connect(process.env.MONGODB_URI, {
        dbName: process.env.MONGODB_DB_NAME || "pacely",
        serverSelectionTimeoutMS: 10000,
      })
      .then((m) => {
        console.log("MongoDB connected");
        return m.connection;
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  return cachedPromise;
};
