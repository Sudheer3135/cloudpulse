import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import mongoose from 'mongoose';

// Must be set before any application module reads the environment.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-definitely-longer-than-32-characters';
process.env.SIMULATION_ENABLED = 'false';

beforeAll(async () => {
  // A separate database per test file, inside the shared in-memory server.
  const dbName = `cloudpulse-test-${Math.random().toString(36).slice(2, 10)}`;
  await mongoose.connect(inject('mongoUri'), { dbName });
  // Create the real indexes (unique email, partial unique dedupe index, ...) so tests exercise them.
  await mongoose.connection.syncIndexes();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
