import mongoose from 'mongoose';

// The driver reconnects after an established connection drops. Retry failed
// initial connections separately, with just one loop for the whole process.
export async function connectWithBackoff(connect, wait, onFailure) {
  let delay = 1000;
  for (;;) {
    try {
      await connect();
      return;
    } catch (error) {
      onFailure(error, delay);
      await wait(delay);
      delay = Math.min(delay * 2, 30000);
    }
  }
}

let startup;
export function connectDB() {
  if (startup) return startup;
  mongoose.connection.on('error', (err) => console.error('MongoDB connection error', err.name));
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
  mongoose.connection.on('connected', () => console.log('MongoDB connected'));
  startup = connectWithBackoff(
    () =>
      mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai-chat', {
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 45000,
      }),
    (delay) => new Promise((resolve) => setTimeout(resolve, delay)),
    (error, delay) => console.warn('MongoDB unavailable', error.name, 'retrying in', delay / 1000, 'seconds'),
  );
  return startup;
}
