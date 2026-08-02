import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/v1/models")) {
      await route.fulfill({ json: { data: [{ id: "alpha-chat" }, { id: "image-only" }] } });
      return;
    }
    if (url.endsWith("/v1/chat/completions")) {
      const body = route.request().postDataJSON() as { model: string };
      await route.fulfill(
        body.model === "alpha-chat"
          ? { json: { choices: [{ message: { content: "OK" } }] } }
          : { status: 422, json: { error: { message: "not a text model" } } },
      );
      return;
    }
    if (url.endsWith("/v1/responses")) {
      await route.fulfill({ status: 422, json: { error: { message: "not supported" } } });
      return;
    }
    await route.continue();
  });
});

test("adds an endpoint and completes a client-side batch", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[placeholder="https://api.example.com/v1"]').fill("https://api.example.com/v1");
  await page.locator("#manual-api-key").fill("sk-playwright-secret");
  await page.locator(".add-button").click();
  await expect(page.locator(".endpoint-row")).toHaveCount(1);
  await expect(page.locator("#probe-concurrency")).toHaveValue("10");
  await page.locator(".run-bar .button-primary").click();

  await expect(page.getByText("alpha-chat")).toBeVisible();
  await expect(page.getByText("image-only")).toBeVisible();
  await expect(page.locator(".probe-status-passed")).toBeVisible();
  await expect(page.locator(".probe-status-failed")).toBeVisible();
  await expect(page.locator(".ad-slot")).toHaveCount(0);
});

test("keeps the mobile page within the viewport", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator("h1")).toBeVisible();
});
