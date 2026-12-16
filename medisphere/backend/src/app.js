const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');

const config = require('./config');
const routes = require('./routes');
const { generalLimiter } = require('./middleware/rateLimit.middleware');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

// The SPA currently relies on inline <script>/<style>; relax CSP accordingly
// until the frontend is split into external bundles.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
        fontSrc: ["'self'", "https://cdnjs.cloudflare.com", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://i.pravatar.cc'],
        connectSrc: ["'self'"],
      },
    },
  })
);
app.use(
  cors({
    origin: config.corsOrigin.length ? config.corsOrigin : true,
    credentials: false,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(generalLimiter);

app.use('/api', routes);

// Serve the built SPA when it exists (same-origin API, no CORS needed).
let staticServed = false;
if (fs.existsSync(path.join(config.staticDir, 'index.html'))) {
  app.use(
    express.static(config.staticDir, {
      index: false,
      maxAge: process.env.STATIC_MAX_AGE || '1h',
    })
  );
  app.get(/^(?!\/api\/).*/, (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(config.staticDir, 'index.html'));
  });
  staticServed = true;
}
app.set('staticServed', staticServed);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
