import { expect, test, type TestInfo } from "@playwright/test";

test.describe("DM failed-message retry", () => {
  test.skip(process.env.PLAYWRIGHT_MOCK_MESSAGES !== "false", "requires the real API client with routed test responses");

  for (const viewport of [
    { width: 390, height: 844, label: "mobile" },
    { width: 1280, height: 800, label: "desktop" },
  ]) {
    test(`${viewport.label}: retry updates the existing row`, async ({ page }, testInfo: TestInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.context().addCookies([
        { name: "sq_session", value: "test", url: "http://localhost:3100" },
      ]);

      const attempts: string[] = [];
      let releaseFirstFailure: (() => void) | undefined;
      let signalFirstPost: (() => void) | undefined;
      const firstPostStarted = new Promise<void>(resolve => { signalFirstPost = resolve; });
      await page.route("**/api/dm/conversations/dm1/messages**", async route => {
        const request = route.request();
        if (request.method() === "GET") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ items: [], nextCursor: null, hasMore: false }),
          });
          return;
        }

        const payload = request.postDataJSON() as { clientMsgId: string; text: string };
        attempts.push(payload.clientMsgId);
        if (attempts.length === 1) {
          signalFirstPost?.();
          await new Promise<void>(resolve => { releaseFirstFailure = resolve; });
        }
        if (attempts.length <= 3) {
          await route.fulfill({ status: 503, body: "temporarily unavailable" });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "message-sent-1",
            conversationId: "dm1",
            senderId: "u1",
            authorUsername: "amaka-eze",
            rank: "nobis",
            sender: { id: "u1", username: "amaka-eze", rank: "nobis" },
            clientMsgId: payload.clientMsgId,
            text: payload.text,
            createdAt: new Date().toISOString(),
            status: "sent",
            reactions: [],
          }),
        });
      });

      await page.goto("/dm/dm1");
      await page.getByRole("combobox", { name: "Message" }).fill("retry this message");
      await page.getByRole("button", { name: "Send message" }).click();
      await firstPostStarted;
      await expect(page.getByText("Sending…")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-sending.png`) });
      releaseFirstFailure?.();

      await expect(page.getByText("Failed")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("message-row")).toHaveCount(1);
      await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-failed.png`) });
      await page.getByRole("button", { name: "Retry" }).click();

      await expect(page.getByText("Failed")).toHaveCount(0);
      await expect(page.getByTestId("message-row")).toHaveCount(1);
      await expect(page.locator('[data-testid="message-row"]').getByText("retry this message")).toBeVisible();
      await expect.poll(() => attempts.length).toBe(4);
      expect(new Set(attempts).size).toBe(1);
      await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-sent.png`) });
    });
  }
});
