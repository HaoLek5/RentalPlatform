import { fileURLToPath } from "node:url";

export default {
  webpack(config) {
    config.resolve.alias["@rent/shared$"] = fileURLToPath(
      new URL("../../packages/shared/src/index.ts", import.meta.url),
    );
    return config;
  },
  devIndicators: false,
  transpilePackages: ["@rent/shared"],
  experimental: { cpus: 2 },
};
