import { vi } from "vitest";
import "./isolatedBaselineNetwork";

// This run exercises SQL and loopback handlers, not real provider erasure.
vi.mock("../routes/community", () => ({
  deleteCommunityPhoto: vi.fn(async () => {}),
  listOwnedCommunityMedia: vi.fn(async () => []),
}));
vi.mock("../services/mountainLegacyMedia", () => ({
  listOwnedLegacyMedia: vi.fn(async () => []),
}));
vi.mock("../services/membershipAccess", () => ({
  deleteRevenueCatCustomer: vi.fn(async () => {}),
}));

