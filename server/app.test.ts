import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("static application host", () => {
  it("does not expose probe or data APIs", async () => {
    const app = await createApp();
    for (const method of ["get", "post"] as const) {
      const response = await request(app)[method](method === "get" ? "/api/health" : "/api/probe");
      expect(response.status).toBe(404);
    }
  });

  it("serves the cached SPA shell", async () => {
    const app = await createApp();
    const response = await request(app).get("/");
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toContain("max-age=60");
    expect(response.text).toContain("ModelProbe");
  });

  it("uses long immutable caching for hashed assets", async () => {
    const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
    const asset = fs
      .readdirSync(path.join(dist, "assets"))
      .find((file) => /\.(js|css)$/.test(file));
    expect(asset).toBeTruthy();
    const app = await createApp();
    const response = await request(app).get(`/assets/${asset}`);
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toContain("immutable");
  });
});
