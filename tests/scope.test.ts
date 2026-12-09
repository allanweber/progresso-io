// @vitest-environment node
import { describe, expect, it } from "vitest";

import { pageWindow } from "@/server/dal/scope";

describe("pageWindow", () => {
  it("uses the first page and the default size when the params are empty", () => {
    expect(pageWindow({}, 25)).toEqual({ page: 1, pageSize: 25, offset: 0 });
  });

  it("clamps the page to 1 and the size to the range 1 to 100", () => {
    expect(pageWindow({ page: 0, pageSize: 500 }, 25)).toEqual({
      page: 1,
      pageSize: 100,
      offset: 0,
    });
    expect(pageWindow({ page: 3.7, pageSize: 0 }, 25)).toEqual({
      page: 3,
      pageSize: 1,
      offset: 2,
    });
  });

  it("calculates the offset from the page and the size", () => {
    expect(pageWindow({ page: 4, pageSize: 40 }, 25).offset).toBe(120);
  });
});
