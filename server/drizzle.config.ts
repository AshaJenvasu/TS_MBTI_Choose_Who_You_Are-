import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/assessment/repositories/schema.ts",
    "./src/identity/repositories/schema.ts",
    "./src/sharing/repositories/schema.ts",
  ],
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://mbti:mbti@localhost:5433/mbti",
  },
});
