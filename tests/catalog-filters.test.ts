// @vitest-environment node
import { describe, expect, it } from "vitest";

import { filterQuery, pageQuery, patchQuery, readFilters } from "@/lib/catalog-filters";
import { foodListQuerySchema } from "@/lib/foods";

const FILTERS = foodListQuerySchema.omit({ search: true, page: true, pageSize: true });

describe("readFilters", () => {
  it("gives no filters when the URL has none", () => {
    expect(readFilters(FILTERS, new URLSearchParams(""))).toEqual({ favorite: false });
  });

  it("reads the valid values with the list schema", () => {
    const params = new URLSearchParams("group=frutas&favorite=true&sort=protein&page=3");
    expect(readFilters(FILTERS, params)).toEqual({
      group: "frutas",
      favorite: true,
      sort: "protein",
    });
  });

  it("ignores each value that the list schema rejects", () => {
    const params = new URLSearchParams("type=lixo&favorite=1&dir=desc");
    expect(readFilters(FILTERS, params)).toEqual({ favorite: false, dir: "desc" });
  });
});

describe("filterQuery", () => {
  it("writes the search and only the set filters", () => {
    const query = filterQuery("arroz", {
      group: undefined,
      type: "",
      favorite: true,
      archived: false,
      dir: "desc",
    });
    expect(query).toBe("search=arroz&favorite=true&dir=desc");
  });

  it("gives back the same filters after a round trip through the URL", () => {
    const filters = { group: "carnes", favorite: true, sort: "fat", dir: "desc" } as const;
    const query = filterQuery("", filters);
    expect(readFilters(FILTERS, new URLSearchParams(query))).toEqual(filters);
  });
});

describe("patchQuery", () => {
  it("sets the new values, removes the cleared values, and goes back to the first page", () => {
    const next = patchQuery("group=frutas&favorite=true&page=4", {
      group: undefined,
      favorite: false,
      type: "preparacao",
    });
    expect(next).toBe("type=preparacao");
  });

  it("keeps the values that the patch does not name", () => {
    expect(patchQuery("search=ovo&sort=fat", { dir: "desc" })).toBe("search=ovo&sort=fat&dir=desc");
  });
});

describe("pageQuery", () => {
  it("adds the page and the page size to the filter query", () => {
    expect(pageQuery("search=ovo", 2, 25)).toBe("search=ovo&page=2&pageSize=25");
    expect(pageQuery("", 1, 40)).toBe("page=1&pageSize=40");
  });
});
