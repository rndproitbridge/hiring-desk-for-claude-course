import { mergeConfig } from "vitest/config";
import base from "./vitest.config.mts";

// Real Claude calls: costs money and needs ANTHROPIC_API_KEY, so it is never part of `npm test`.
const live = mergeConfig(base, { test: { testTimeout: 240_000 } });
live.test!.include = ["tests/live/**/*.test.ts"];
export default live;
