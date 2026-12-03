import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from '@/config/env.js';
import { routes } from '@/routes/index.js';
import { errorHandler } from '@/middlewares/error.middleware.js';
import { sendError } from '@/views/response.view.js';
import { AppError } from '@/utils/AppError.js';
import { generalRateLimiter } from '@/middlewares/rateLimit.middleware.js';

// Express Application Factory & Configuration
const app: Express = express();

// Trust reverse proxy (essential for Render / Cloudflare rate-limiting and secure headers)
app.set('trust proxy', 1);

// Security headers — XSS protection, content-type sniffing, frameguard, etc.
app.use(helmet());

// Robust CORS configuration supporting frontend ports, Vercel deployments, and preflight checks
const configuredClientUrls = env.CLIENT_URL.split(',').map((u) => u.trim().replace(/\/$/, ''));
const allowedOrigins = [
  ...configuredClientUrls,
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
];

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps, curl, or Postman)
    if (!origin) {
      return callback(null, true);
    }

    const cleanOrigin = origin.replace(/\/$/, '');
    let hostname = '';
    try {
      hostname = new URL(cleanOrigin).hostname;
    } catch {
      return callback(new AppError(403, `CORS policy: Origin ${origin} not allowed`));
    }

    if (
      allowedOrigins.includes(cleanOrigin) ||
      hostname.endsWith('.vercel.app') ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      env.NODE_ENV === 'development'
    ) {
      return callback(null, true);
    }
    return callback(new AppError(403, `CORS policy: Origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  exposedHeaders: ['Set-Cookie'],
};

app.use(cors(corsOptions));

// Explicit preflight handler for all routes using the same CORS policy
app.options('*', cors(corsOptions));

// Body and Cookie Parsers (10mb limit for Cloudinary media uploads strictly under 2mb)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser(env.COOKIE_SECRET));

// API v1 Routing with general rate limiter
app.use('/api/v1', generalRateLimiter, routes);

// 404 Not Found Handler
app.use((_req: Request, res: Response) => {
  sendError(res, 'Requested resource route does not exist on PujaCircle API.', 404);
});

// Global Error Handler
app.use(errorHandler);

export { app };
