import mongoose from "mongoose";

export const FRIENDLY_SERVER_ERROR =
  "We're having trouble loading this right now. Please try again in a moment.";

/**
 * Returns false and sends a 503 JSON error when the database connection is unavailable.
 */
export function ensureDbReady(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ message: FRIENDLY_SERVER_ERROR });
    return false;
  }
  return true;
}
