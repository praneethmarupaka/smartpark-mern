import { recordRequest } from '../services/monitoring.service.js';

export const metricsMiddleware = (req, res, next) => {
  const path = req.originalUrl.split('?')[0];
  if (path.startsWith('/api/admin/monitoring')) return next();
  const started = process.hrtime.bigint();
  let recorded = false;
  const record = () => {
    if (recorded) return;
    recorded = true;
    recordRequest({
      method: req.method,
      route: req.route?.path || path,
      statusCode: res.writableEnded ? res.statusCode : 499,
      durationMs: Number(process.hrtime.bigint() - started) / 1000000
    });
  };
  res.on('finish', record);
  res.on('close', record);
  next();
};
