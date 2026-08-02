import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";

const directory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(directory, "..");

export interface CreateAppOptions {
  dev?: boolean;
}

/**
 * The server is deliberately a static asset host. API keys, model lists,
 * probe requests, results and local database contents never cross this app.
 */
export async function createApp({ dev = false }: CreateAppOptions = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: dev
        ? false
        : {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
              styleSrc: ["'self'"],
              imgSrc: ["'self'", "data:"],
              connectSrc: ["'self'", "http:", "https:"],
              fontSrc: ["'self'"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              frameAncestors: ["'none'"],
            },
          },
    }),
  );

  if (dev) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const dist = path.join(projectRoot, "dist");
    app.use(
      express.static(dist, {
        index: false,
        maxAge: "1y",
        immutable: true,
        setHeaders(response, filePath) {
          if (path.basename(filePath) === "index.html") {
            response.setHeader(
              "Cache-Control",
              "public, max-age=60, stale-while-revalidate=300",
            );
          } else {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );
    app.use("/api", (_request, response) => {
      response.status(404).type("text/plain").send("Not found");
    });
    app.get("*splat", (_request, response, next) => {
      response.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      response.sendFile(path.join(dist, "index.html"), (error) => {
        if (error) next(error);
      });
    });
  }

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    response.status(500).type("text/plain").send(error instanceof Error ? error.message : "Internal server error");
  });

  return app;
}
