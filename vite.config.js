import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function attachValdApiMiddleware(middlewares) {
  const routes = {
    '/api/vald/test-connection': () => import('./api/vald/test-connection.js'),
    '/api/vald/profiles': () => import('./api/vald/profiles.js'),
    '/api/vald/sync': () => import('./api/vald/sync.js'),
    '/api/patient-portal': () => import('./api/patient-portal.js')
  };

  middlewares.use(async (req, res, next) => {
    const rawUrl = req.url || '';
    const pathname = rawUrl.split('?')[0];
    const loader = routes[pathname];
    if (!loader) return next();

    try {
      const urlObj = new URL(rawUrl, 'http://localhost');
      req.query = Object.fromEntries(urlObj.searchParams.entries());
      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (obj) => {
        if (!res.headersSent) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify(obj));
      };
      const mod = await loader();
      await mod.default(req, res);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          ok: false,
          error: err?.cause?.message
            ? `${err.message} (${err.cause.message})`
            : err?.message || 'Errore interno middleware VALD'
        })
      );
    }
  });
}

function valdApiVitePlugin() {
  return {
    name: 'vald-api-dev-bridge',
    configureServer(server) {
      attachValdApiMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachValdApiMiddleware(server.middlewares);
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  Object.entries(env).forEach(([k, v]) => {
    if (process.env[k] === undefined) {
      process.env[k] = v;
    }
  });

  return {
    plugins: [react(), valdApiVitePlugin()],
    server: {
      port: 3000,
      host: true,
      allowedHosts: true,
      open: true
    }
  };
});
