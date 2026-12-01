import "dotenv/config";
import { defineConfig } from "prisma/config";
import { PrismaPg } from "@prisma/adapter-pg";

/* Migrations use Prisma's standard schema engine by default.
   Set PRISMA_JS_SCHEMA_ENGINE=1 to use the WASM schema engine through the pg adapter instead
   (for environments that can't download Prisma's engine binaries). */
export default process.env.PRISMA_JS_SCHEMA_ENGINE === "1"
  ? defineConfig({
      schema: "prisma/schema.prisma",
      experimental: { adapter: true },
      engine: "js",
      adapter: async () => new PrismaPg({ connectionString: process.env.DATABASE_URL! })
    })
  : defineConfig({ schema: "prisma/schema.prisma" });
