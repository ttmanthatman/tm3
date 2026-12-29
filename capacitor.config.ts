import type { CapacitorConfig } from "@capacitor/cli";

// No remote server or privileged plugin bridge is injected into room pages.
const config: CapacitorConfig = {
  appId: "us.xiaogushi.liao",
  appName: "畅聊吧",
  webDir: "dist/client"
};
export default config;
