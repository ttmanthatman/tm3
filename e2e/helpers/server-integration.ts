import { test } from "@playwright/test";

export function serverIntegrationTest(suite: string) {
  // The application module can build only one Fastify instance per process.
  return test.extend<object, { serverIntegrationSuite: string }>({
    serverIntegrationSuite: [suite, { scope: "worker" }]
  });
}
