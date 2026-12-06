import { webkit } from "@playwright/test";

export async function launchWebKitServer() {
  const server = await webkit.launchServer();
  try {
    const browser = await webkit.connect(server.wsEndpoint());
    return {
      browser,
      async close() {
        // Stop the owned process without waiting for Linux WebKit to shut down gracefully.
        await server.kill();
        await browser.close();
      }
    };
  } catch (error) {
    await server.kill();
    throw error;
  }
}
