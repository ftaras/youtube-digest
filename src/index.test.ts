import { describe, expect, it } from "vitest";
import { main } from "./index.js";

describe("toolchain smoke test", () => {
  it("runs TypeScript tests", () => {
    expect(main()).toBe("youtube-digest");
  });
});
