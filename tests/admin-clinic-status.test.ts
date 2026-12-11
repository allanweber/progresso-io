import { describe, expect, it } from "vitest";

import { clinicInvoiceState, clinicStatus, daysBetweenIso } from "@/lib/admin";

const now = new Date("2026-03-10T12:00:00Z");

describe("clinicStatus", () => {
  it("returns blocked before any plan state", () => {
    expect(
      clinicStatus(
        { plan: "solo", trialEndsAt: null, blockedAt: "2026-03-01T00:00:00Z" },
        now,
      ),
    ).toBe("blocked");
  });

  it("returns subscribed for a paid plan", () => {
    expect(
      clinicStatus({ plan: "clinica", trialEndsAt: null, blockedAt: null }, now),
    ).toBe("subscribed");
  });

  it("returns trial while the trial runs and trial_ended after it", () => {
    expect(
      clinicStatus(
        { plan: "free", trialEndsAt: "2026-03-20T00:00:00Z", blockedAt: null },
        now,
      ),
    ).toBe("trial");
    expect(
      clinicStatus(
        { plan: "free", trialEndsAt: "2026-03-01T00:00:00Z", blockedAt: null },
        now,
      ),
    ).toBe("trial_ended");
  });

  it("returns free for a free clinic without a trial", () => {
    expect(
      clinicStatus({ plan: "free", trialEndsAt: null, blockedAt: null }, now),
    ).toBe("free");
  });
});

describe("clinicInvoiceState", () => {
  it("returns overdue with the days since the oldest overdue due date", () => {
    expect(
      clinicInvoiceState(
        { overdueSince: "2026-03-01", nextDueDate: "2026-03-15" },
        "2026-03-10",
      ),
    ).toEqual({ state: "overdue", daysLate: 9 });
  });

  it("returns upcoming when only a future invoice is pending", () => {
    expect(
      clinicInvoiceState(
        { overdueSince: null, nextDueDate: "2026-03-15" },
        "2026-03-10",
      ),
    ).toEqual({ state: "upcoming", daysLate: 0 });
  });

  it("returns none without pending invoices", () => {
    expect(
      clinicInvoiceState({ overdueSince: null, nextDueDate: null }, "2026-03-10"),
    ).toEqual({ state: "none", daysLate: 0 });
  });
});

describe("daysBetweenIso", () => {
  it("counts whole days across a month boundary", () => {
    expect(daysBetweenIso("2026-02-27", "2026-03-02")).toBe(3);
  });
});
