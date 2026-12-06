import { webkit, type BrowserContext } from "@playwright/test";

export async function launchWebKitServer() {
  const server = await webkit.launchServer();
  try {
    const browser = await webkit.connect(server.wsEndpoint());
    return {
      browser,
      async close(context?: BrowserContext) {
        let deadline: ReturnType<typeof setTimeout> | undefined;
        try {
          if (context) {
            // Give Playwright time to flush the trace before stopping the owned process.
            await Promise.race([
              context.close(),
              new Promise<void>(resolve => { deadline = setTimeout(resolve, 5_000); })
            ]);
          }
        } finally {
          clearTimeout(deadline);
          // Stop the owned process without waiting for Linux WebKit to shut down gracefully.
          await server.kill();
          await browser.close();
        }
      }
    };
  } catch (error) {
    await server.kill();
    throw error;
  }
}
