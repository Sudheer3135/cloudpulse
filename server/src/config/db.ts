import mongoose from 'mongoose';

export async function connectDatabase(uri: string): Promise<void> {
  // Reject query filters on fields that are not in the schema instead of silently ignoring them.
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
