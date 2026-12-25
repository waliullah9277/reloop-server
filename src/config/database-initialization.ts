import { connectDB } from "./db.js";
import { initializeIndexes } from "./indexes.js";

let initializationPromise: Promise<void> | null = null;

export function ensureDatabaseInitialized(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await connectDB();
      await initializeIndexes();

      console.log("ReLoop database is ready.");
    })().catch((error) => {
      initializationPromise = null;
      throw error;
    });
  }

  return initializationPromise;
}
