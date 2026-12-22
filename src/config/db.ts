import { MongoClient, Db } from "mongodb";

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

    client = new MongoClient(uri);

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

export function getDB(): Db {
  if (!database) {
    throw new Error("Database is not connected. Call connectDB() first.");
  }

  return database;
}
