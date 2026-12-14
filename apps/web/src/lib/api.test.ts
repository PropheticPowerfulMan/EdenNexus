import { describe, it, expect, vi, afterEach } from "vitest";
import { api, ApiError, localize, courseTone } from "./api";
afterEach(() => vi.unstubAllGlobals());
describe("localized course discovery", () => {
  it("uses French titles and explicit English fallback", () => {
    expect(localize({ title: "History", title_fr: "Histoire" }, "fr")).toBe(
      "Histoire",
    );
    expect(localize({ title: "History" }, "fr")).toBe("History");
  });
  it("groups courses by education, discipleship and heritage", () => {
    expect(courseTone({ image_key: "kongo", category: "heritage" })).toBe(
      "heritage",
    );
    expect(courseTone({ image_key: "faith", category: "discipleship" })).toBe(
      "faith",
    );
    expect(courseTone({ image_key: "teaching", category: "academy" })).toBe(
      "teaching",
    );
  });
});
describe("private API session", () => {
  it("refuses a write when CSRF cannot be established", async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", request);
    await expect(api("/journals/", { method: "POST" })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("refreshes the CSRF token after login and never caches journal responses", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ csrfToken: "before" }))
      .mockResolvedValueOnce(Response.json({ id: 1 }))
      .mockResolvedValueOnce(Response.json({ csrfToken: "after" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", request);
    await api("/auth/login/", { method: "POST" });
    await api("/journals/1/", { method: "DELETE" });
    expect(request).toHaveBeenLastCalledWith(
      "/api/v1/journals/1/",
      expect.objectContaining({
        cache: "no-store",
        credentials: "same-origin",
        headers: expect.objectContaining({ "X-CSRFToken": "after" }),
      }),
    );
  });
});
