import dns from "dns";
import mongoose from "mongoose";

let connectingPromise = null;

/**
 * Connect to MongoDB using MONGO_URI and log the connection result or exact error.
 */
export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return true;
  }

  if (connectingPromise) {
    return connectingPromise;
  }

  const uri = process.env.MONGO_URI?.trim();

  if (!uri || uri === "PASTE_MY_ATLAS_STRING_HERE") {
    console.error(
      "MongoDB connection error: MONGO_URI is not configured in server/.env"
    );
    return false;
  }

  // On Windows setups where Node's c-ares resolver defaults to loopback-only,
  // mongodb+srv:// SRV lookups fail with ECONNREFUSED unless public resolvers are set.
  const currentDns = dns.getServers();
  if (
    currentDns.length === 0 ||
    currentDns.every((server) => server === "127.0.0.1" || server === "::1")
  ) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  if (mongoose.connection.listenerCount("error") === 0) {
    mongoose.connection.on("error", (err) => {
      console.error("MongoDB connection error:", err);
    });
  }

  const isProduction = process.env.NODE_ENV === "production";
  const timeoutMs = isProduction ? 10000 : 5000;

  connectingPromise = (async () => {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: timeoutMs,
        connectTimeoutMS: timeoutMs,
      });
      console.log("MongoDB connected");
      return true;
    } catch (error) {
      console.error("MongoDB connection error:", error);
      return false;
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}
