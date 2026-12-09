import crypto from 'crypto';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import vendorRoutes from './routes/vendor';
import marketRoutes from './routes/market';
import deliveryRoutes from './routes/delivery';
import modulesRoutes from './routes/modules';
import { errorHandler } from './middleware/errorHandler';
import { apiRateLimiter, sanitizeInput } from './middleware/security';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      frameguard: { action: 'deny' },
      noSniff: true,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
  app.use(sanitizeInput);
  app.use(apiRateLimiter);
  app.use((req, res, next) => {
    const correlationId = (req.headers['x-correlation-id'] as string) || crypto.randomUUID();
    req.correlationId = correlationId;
    res.setHeader('x-correlation-id', correlationId);
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'local-market-api' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/vendor', vendorRoutes);
  app.use('/api/market', marketRoutes);
  app.use('/api/delivery', deliveryRoutes);
  app.use('/api/modules', modulesRoutes);

  app.use(errorHandler);
  return app;
}
