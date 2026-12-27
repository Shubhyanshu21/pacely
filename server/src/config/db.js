const mongoose = require("mongoose");

module.exports = async function connectDB() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
  if (!/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI))
    throw new Error("MONGODB_URI must start with mongodb:// or mongodb+srv://");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
    throw new Error("JWT_SECRET must be set and at least 32 characters long");
  mongoose.set("strictQuery", true);
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log("MongoDB connected");
};
