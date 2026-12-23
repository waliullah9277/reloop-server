import "dotenv/config";

import app from "./src/app.js";
import { connectDB } from "./src/config/db.js";
import { initializeIndexes } from "./src/config/indexes.js";

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    // Connect MongoDB
    await connectDB();

    // Initialize database indexes
    await initializeIndexes();

    // Start Express server
    app.listen(PORT, () => {
      console.log(`ReLoop API running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

startServer();
