import "dotenv/config";

import app from "./src/app.js";
import { ensureDatabaseInitialized } from "./src/config/database-initialization.js";

const PORT = Number(process.env.PORT || 5000);
const HOST = "0.0.0.0";

async function startServer() {
  try {
    if (!Number.isInteger(PORT) || PORT <= 0 || PORT > 65535) {
      throw new Error(`Invalid server port: ${process.env.PORT}`);
    }

    await ensureDatabaseInitialized();

    app.listen(PORT, HOST, () => {
      console.log(`ReLoop API running at http://${HOST}:${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

void startServer();
