import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import authRoutes from './modules/auth/auth.routes';
import { usersRoutes, adminUsersRoutes } from './modules/users/users.routes';
import { feedbackRoutes, adminFeedbackRoutes } from './modules/feedback/feedback.routes';
import { adminOrdersRoutes } from './modules/admin-orders/admin-orders.routes';
import { adminReportsRoutes } from './modules/reports/reports.routes';
import { orderRoutes } from './modules/orders/orders.routes';
import { adminOrderRoutes } from './modules/orders/admin-orders.routes';
import { riderOrderRoutes } from './modules/orders/rider-orders.routes';
import { errorHandler } from './middleware/errorHandler';
import restaurantRoutes from './modules/restaurants/restaurant.routes';
import settingsRoutes from './modules/settings/settings.routes';
import { feesRoutes } from './modules/fees/fees.routes';
import {
  adminPaymentsRoutes,
  orderInvoiceRoutes,
  riderOrderPaymentRoutes,
  riderPaymentsRoutes,
} from './modules/payments/payments.routes';
import uploadRoutes from './modules/uploads/upload.routes';
import adminRestaurantRoutes from
  './modules/restaurants/admin-restaurant.routes';

const app = express();

// Middlewares
const allowedOrigins = env.CORS_ORIGINS.split(',').map(o => o.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, postman)
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        callback(null, true);
      } else {
        callback(null, true); 
      }
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check (Section 7.1, 7.5, NFR04)
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', usersRoutes);
app.use('/api/v1/feedback', feedbackRoutes);
app.use('/api/v1/admin/feedback', adminFeedbackRoutes);
app.use('/api/v1/admin/reports', adminReportsRoutes);
app.use('/api/v1/admin/orders', adminOrdersRoutes);
app.use('/api/v1/admin/orders', adminOrderRoutes);
app.use('/api/v1/admin', adminUsersRoutes);
app.use('/api/v1/restaurants', restaurantRoutes);
app.use('/api/v1/admin/settings', settingsRoutes);
app.use('/api/v1/fees', feesRoutes);
app.use('/api/v1/orders', orderInvoiceRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/rider/payments', riderPaymentsRoutes);
app.use('/api/v1/rider/orders', riderOrderPaymentRoutes);
app.use('/api/v1/rider/orders', riderOrderRoutes);
app.use('/api/v1/admin/payments', adminPaymentsRoutes);
app.use('/api/v1/admin/uploads', uploadRoutes);
app.use('/api/v1/admin/restaurants', adminRestaurantRoutes);
// Catch-all 404 for undefined routes
app.use((_req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'The requested route does not exist.',
      details: null,
    },
  });
});

// Error handling middleware
app.use(errorHandler);

export default app;
