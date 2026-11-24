import { describe, expect, it } from "vitest";
import { safeName } from "./name";

describe("safeName", () => {
  it("drops paths and unsafe characters", () => {
    expect(safeName("../../etc/passwd")).toBe("passwd");
    expect(safeName("notes (final).txt")).toBe("notes (final).txt");
    expect(safeName("a/b\\c?.png")).toBe("c_.png");
    expect(safeName("")).toBe("file");
    expect(safeName("...")).toBe("file");
  });
});
