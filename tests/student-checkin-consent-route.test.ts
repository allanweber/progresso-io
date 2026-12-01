// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TenantContext } from "@/server/tenant";

const getTenantContext = vi.fn<() => Promise<TenantContext | null>>();
vi.mock("@/server/tenant", () => ({
  getTenantContext: () => getTenantContext(),
}));

const getMyPrivacy = vi.fn();
const getMyStudentId = vi.fn(async () => "6f8a2b1c-3d4e-4f5a-8b6c-9d0e1f2a3b4c");
const createStudentCheckin = vi.fn<(...args: unknown[]) => Promise<{ id: string }>>(
  async () => ({ id: "c1" }),
);
vi.mock("@/server/dal", () => ({
  studentPrivacy: { getMyPrivacy: () => getMyPrivacy() },
  studentCheckins: {
    getMyStudentId: () => getMyStudentId(),
    createStudentCheckin: (...args: unknown[]) => createStudentCheckin(...args),
  },
}));

const putCheckinPhoto = vi.fn(async () => "checkins/key.webp");
vi.mock("@/server/r2", () => ({
  putCheckinPhoto: () => putCheckinPhoto(),
  validateCheckinPhoto: () => ({ ok: true }),
}));

import { POST } from "@/app/api/student/checkin/route";

const ALUNO: TenantContext = {
  db: {} as TenantContext["db"],
  clinicId: "clinic-1",
  userId: "aluno-1",
  role: "aluno",
};
const POSES = ["frente", "costas", "lado_esquerdo", "lado_direito"];

function call(withPhotos: boolean) {
  const fd = new FormData();
  fd.set("weightKg", "70,5");
  if (withPhotos) {
    for (const pose of POSES) {
      fd.set(pose, new File([new Uint8Array([1, 2, 3])], `${pose}.webp`, { type: "image/webp" }));
    }
  }
  return POST(
    new Request("http://localhost/api/student/checkin", { method: "POST", body: fd }),
    { params: Promise.resolve({}) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getTenantContext.mockResolvedValue(ALUNO);
});

describe("POST /api/student/checkin and the photo consent", () => {
  it("accepts a check-in without photos when there is no consent", async () => {
    getMyPrivacy.mockResolvedValue({ photoConsentAt: null, deletionRequestedAt: null });
    const res = await call(false);
    expect(res.status).toBe(201);
    expect(createStudentCheckin).toHaveBeenCalledWith(
      ALUNO,
      expect.objectContaining({ photos: [] }),
    );
    expect(putCheckinPhoto).not.toHaveBeenCalled();
  });

  it("refuses photos when there is no consent", async () => {
    getMyPrivacy.mockResolvedValue({ photoConsentAt: null, deletionRequestedAt: null });
    const res = await call(true);
    expect(res.status).toBe(403);
    expect(putCheckinPhoto).not.toHaveBeenCalled();
    expect(createStudentCheckin).not.toHaveBeenCalled();
  });

  it("requires the four photos when there is a consent", async () => {
    getMyPrivacy.mockResolvedValue({
      photoConsentAt: "2026-12-01T09:00:00.000Z",
      deletionRequestedAt: null,
    });
    expect((await call(false)).status).toBe(422);
    const res = await call(true);
    expect(res.status).toBe(201);
    expect(putCheckinPhoto).toHaveBeenCalledTimes(4);
  });
});
