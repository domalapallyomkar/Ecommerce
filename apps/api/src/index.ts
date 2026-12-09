import 'dotenv/config';
import { createApp } from './app';
import { initDatabase, prisma } from './lib/prisma';

const PORT = Number(process.env.PORT) || 4000;

async function bootstrap() {
  await initDatabase();
  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`Local Market Enterprise API listening on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start API server:', err);
  process.exit(1);
});
