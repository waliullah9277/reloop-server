import { setServers } from "node:dns";
import { MongoClient, Db } from "mongodb";

/* -----------------------------------------------
   CUSTOM DNS CONFIGURATION
------------------------------------------------ */

const dnsGlobal = globalThis as typeof globalThis & {
  __reloopServerDnsConfigured?: boolean;
};

if (!dnsGlobal.__reloopServerDnsConfigured) {
  setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1", "1.0.0.1"]);

  dnsGlobal.__reloopServerDnsConfigured = true;

  console.log("ReLoop custom DNS resolvers configured.");
}

/* -----------------------------------------------
   MONGODB CONNECTION
------------------------------------------------ */

let client: MongoClient | null = null;
let database: Db | null = null;

export async function connectDB(): Promise<Db> {
  try {
    const uri = process.env.MONGODB_URI;
    const dbName = process.env.DATABASE_NAME || "reloop";

    if (!uri) {
      throw new Error(
        "MONGODB_URI is missing from environment variables. Please check your .env file.",
      );
    }

    if (!client) {
      client = new MongoClient(uri, {
        maxPoolSize: 10,
        minPoolSize: 0,
        maxConnecting: 2,
        maxIdleTimeMS: 60_000,
        serverSelectionTimeoutMS: 15_000,
        connectTimeoutMS: 10_000,
        retryReads: true,
        retryWrites: true,
      });
    }

    await client.connect();

    database = client.db(dbName);

    await database.command({ ping: 1 });

    console.log("MongoDB connected successfully!");

    return database;
  } catch (error) {
    console.error("MongoDB connection failed:", error);

    throw error;
  }
}

/* -----------------------------------------------
   GET DATABASE
------------------------------------------------ */

export function getDB(): Db {
  if (!database) {
    throw new Error("Database is not connected. Call connectDB() first.");
  }

  return database;
}
