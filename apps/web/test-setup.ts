import { mock } from "bun:test";

mock.module("$app/environment", () => ({
  browser: false,
  dev: true,
  building: false,
  version: "test",
}));

mock.module("$env/dynamic/public", () => ({
  env: {
    PUBLIC_API_URL: "http://localhost:3001",
  },
}));
