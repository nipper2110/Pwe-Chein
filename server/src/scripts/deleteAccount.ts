/**
 * For the person running the site: delete an account asked for by email, or an abusive one, exactly the way the
 * app does it (both collections together). Without --yes it only shows what it would do.
 *
 *   npm run delete-account -- someone@example.com               schedule deletion (30-day recovery)
 *   npm run delete-account -- someone@example.com --now         delete permanently now
 *   add --yes to really do it
 */
import mongoose from "mongoose";
import { connectDb } from "../db.js";
import { Prediction } from "../models/Prediction.js";
import { User } from "../models/User.js";
import { deleteAccountNow, scheduleDeletion } from "../services/account/deletion.js";

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
const unknown = args.filter((a) => a.startsWith("--") && a !== "--now" && a !== "--yes");

if (!email || unknown.length > 0) {
  console.error("Usage: npm run delete-account -- <email> [--now] [--yes]");
  process.exit(1);
}

await connectDb();
try {
  const user = await User.findOne({ email });
  if (!user) {
    console.log("No account with that email.");
  } else {
    const predictions = await Prediction.countDocuments({ userId: user._id });
    const now = args.includes("--now");
    console.log(`Account found: ${user.favorites.length} followed team(s), ${predictions} prediction(s)${user.purgeAt ? `, already pending until ${user.purgeAt.toISOString()}` : ""}.`);
    console.log(now ? "Action: PERMANENT deletion now (cannot be undone)." : "Action: schedule deletion with a 30-day recovery period.");
    if (!args.includes("--yes")) {
      console.log("Nothing was changed. Add --yes to do it.");
    } else if (now) {
      await deleteAccountNow(user._id);
      console.log("Deleted.");
    } else {
      const pending = await scheduleDeletion(user._id);
      console.log(`Scheduled. It becomes final on ${pending?.purgeAt.toISOString()}.`);
    }
  }
} finally {
  await mongoose.disconnect();
}
