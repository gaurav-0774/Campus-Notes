import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../src/config/db.js";
import { User } from "../src/models/User.js";

async function main() {
  const emailArg = process.argv[2]?.trim().toLowerCase();
  if (!emailArg) {
    console.error("Usage: node scripts/makeAdmin.js <email>");
    process.exit(1);
  }

  const connected = await connectDB();
  if (!connected) {
    console.error("Unable to connect to MongoDB.");
    process.exit(1);
  }

  try {
    const user = await User.findOne({ email: emailArg });
    if (!user) {
      console.error(`No user found with email: ${emailArg}`);
      process.exitCode = 1;
      return;
    }

    user.role = "admin";
    await user.save();
    console.log(`Promoted ${user.name} (${user.email}) to admin.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("Failed to promote admin:", err);
  process.exit(1);
});
