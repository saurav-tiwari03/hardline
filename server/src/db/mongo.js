// MongoDB connection. Optional: without MONGODB_URI, getDb() returns null and repositories no-op.
import { MongoClient } from 'mongodb';
import { env } from '../config/env.js';
import { log } from '../utils/logger.js';

let client = null;
let db = null;

export async function connectMongo() {
  if (!env.mongoUri) { log.warn('MONGODB_URI not set: stats disabled'); return null; }
  try {
    client = await new MongoClient(env.mongoUri, { serverSelectionTimeoutMS: 8000 }).connect();
    db = client.db(env.mongoDb);
    log.info(`MongoDB connected (db: ${env.mongoDb})`);
  } catch (e) {
    log.error('MongoDB connection failed, stats disabled:', e.message);
  }
  return db;
}

export const getDb = () => db;

export async function closeMongo() {
  await client?.close().catch(() => {});
  client = db = null;
}
