import mongoose from 'mongoose';

export async function connectDB(uri: string): Promise<void> {
  if (!uri) {
    throw new Error('MONGODB_URI is not configured');
  }
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}

export function isDBReady(): boolean {
  return mongoose.connection.readyState === 1;
}
