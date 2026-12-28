import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  functions: {
    portfolioapi: {
      name: "portfolio content API",
      source: "functions/portfolio-api/index.ts",
    },
  },
  buckets: {
    'portfolio-media': { access: 'public_read' },
  },
  preview: {
    realtime: true,
  },
  auth: true,
  aiGateway: true,
  // Branch policy: per-branch tuning
  branch: (branch) => {
    const functionRuntime = {
      functions: {
        portfolioapi: {
          runtime: "nodejs24" as const,
        },
      },
    };
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return functionRuntime;
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ...functionRuntime, ttl: "7d" };
    }
    // Existing branch: no changes
    return functionRuntime;
  },
});
