import express from "express";
import { createServer } from "http";
import net from "net";
import path from "path";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { z } from "zod";
import { createLeadSchema, updateLeadStatusSchema } from "../../shared/leads";
import {
  createDemoLeads,
  createLead,
  deleteLead,
  listLeads,
  serializeLead,
  updateLeadStatus,
} from "../db";
import {
  attemptAdminLogin,
  clearAdminCookie,
  isAdminRequest,
  requireAdmin,
} from "../adminAuth";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { registerStorageProxy } from "./storageProxy";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

function sendApiError(res: express.Response, error: unknown) {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: "Invalid request data",
      details: error.flatten(),
    });
    return;
  }

  console.error("[API] Request failed", error);
  res.status(500).json({
    error: "Internal server error",
  });
}

// Unversioned admin assets revalidate like HTML so admin fixes reach staff immediately.
function setStaticCacheHeaders(res: express.Response, filePath: string) {
  const revalidate =
    filePath.endsWith(".html") || /[\\/]admin\.(?:js|css)$/.test(filePath);
  res.setHeader(
    "Cache-Control",
    revalidate ? "no-cache" : "public, max-age=604800"
  );
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerStorageProxy(app);

  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);

  // Public lead submission endpoint for the marketing form
  app.post("/api/leads", async (req, res) => {
    try {
      const input = createLeadSchema.parse(req.body);
      const lead = await createLead(input);
      res.status(201).json({ lead: serializeLead(lead) });
    } catch (error) {
      sendApiError(res, error);
    }
  });

  // ─── Admin auth ────────────────────────────────────────────────
  // POST /api/admin/login   — username + password → issues httpOnly cookie
  // POST /api/admin/logout  — clears the admin cookie
  // GET  /api/admin/me      — returns whether the caller has a valid session
  app.post("/api/admin/login", async (req, res) => {
    try {
      const result = await attemptAdminLogin(req, res, req.body);
      if (!result.ok) {
        res.status(result.status || 401).json({ error: result.error || "Unauthorized" });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      sendApiError(res, error);
    }
  });

  app.post("/api/admin/logout", async (req, res) => {
    clearAdminCookie(req, res);
    res.json({ ok: true });
  });

  app.get("/api/admin/me", async (req, res) => {
    const ok = await isAdminRequest(req);
    res.json({ authenticated: ok });
  });

  // ─── Protected admin lead endpoints ───────────────────────────
  // Everything below requires a valid admin session cookie.
  const adminOnly = requireAdmin();

  app.get("/api/admin/leads", adminOnly, async (_req, res) => {
    try {
      const leads = await listLeads();
      res.json({ leads: leads.map(serializeLead) });
    } catch (error) {
      sendApiError(res, error);
    }
  });

  app.patch("/api/admin/leads/:leadId", adminOnly, async (req, res) => {
    try {
      const leadId = String(req.params.leadId || "").trim();
      if (!leadId) {
        res.status(400).json({ error: "Lead id is required" });
        return;
      }

      const input = updateLeadStatusSchema.parse(req.body);
      const lead = await updateLeadStatus(leadId, input.status);

      if (!lead) {
        res.status(404).json({ error: "Lead not found" });
        return;
      }

      res.json({ lead: serializeLead(lead) });
    } catch (error) {
      sendApiError(res, error);
    }
  });

  app.delete("/api/admin/leads/:leadId", adminOnly, async (req, res) => {
    try {
      const leadId = String(req.params.leadId || "").trim();
      if (!leadId) {
        res.status(400).json({ error: "Lead id is required" });
        return;
      }

      const removed = await deleteLead(leadId);
      if (!removed) {
        res.status(404).json({ error: "Lead not found" });
        return;
      }

      res.json({ ok: true });
    } catch (error) {
      sendApiError(res, error);
    }
  });

  app.post("/api/admin/leads/demo", adminOnly, async (_req, res) => {
    try {
      const leads = await createDemoLeads();
      res.status(201).json({ leads: leads.map(serializeLead) });
    } catch (error) {
      sendApiError(res, error);
    }
  });

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  // Serve the copied static marketing site and admin dashboard directly from source files.
  // This preserves the exact provided site structure, including /admin.html and its assets.
  // HTML always revalidates so deploys show up at once; images, fonts and versioned CSS/JS are
  // browser-cached for a week so repeat visits do not refetch the logo and hero poster.
  app.use(
    express.static(path.resolve(process.cwd(), "client"), {
      setHeaders: setStaticCacheHeaders,
    })
  );

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
