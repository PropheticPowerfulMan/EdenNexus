import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bookAction,
  filePath,
  requestBook,
  type Edition,
} from "./bookshop-access";

const id = "7368468a-1d2d-4072-95e1-39dbfad9012f";
const book: Edition = {
  id,
  title: "Test",
  language: "fr",
  amount_minor: 1000,
  currency: "EUR",
  pages: 3,
  mode: "stripe_live",
  access: null,
  free: false,
  listed: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("catalogue actions", () => {
  it("requires sign-in, including for books offered to members", () => {
    const free: Edition = {
      ...book,
      mode: "members",
      free: true,
      amount_minor: 0,
    };
    expect(bookAction(book, false, false)).toBe("sign-in");
    expect(bookAction(free, false, false)).toBe("sign-in");
    expect(bookAction(free, true, false)).toBe("unavailable");
    expect(bookAction({ ...free, access: "member" }, true, false)).toBe("read");
    expect(
      bookAction({ ...free, access: "member", listed: false }, true, false),
    ).toBe("unavailable");
  });
  it("waits for payment and keeps a purchased edition available after delisting", () => {
    expect(bookAction(book, true, false)).toBe("buy");
    expect(bookAction({ ...book, access: "open" }, true, false)).toBe("buy");
    expect(bookAction({ ...book, access: "member" }, true, false)).toBe(
      "unavailable",
    );
    expect(
      bookAction({ ...book, access: "paid", listed: false }, true, false),
    ).toBe("read");
  });
  it("reserves draft previews for authenticated managers", () => {
    const preview: Edition = { ...book, listed: false, access: "preview" };
    expect(bookAction(preview, false, true)).toBe("sign-in");
    expect(bookAction(preview, true, false)).toBe("unavailable");
    expect(bookAction(preview, true, true)).toBe("read");
  });
});

describe("private PDF requests", () => {
  it.each(["download", "read"] as const)(
    "checks the %s endpoint without caching the PDF",
    async (action) => {
      const fetcher = vi.fn(
        async () =>
          new Response("%PDF-1.7", {
            headers: { "Content-Type": "application/pdf" },
          }),
      );
      vi.stubGlobal("fetch", fetcher);
      const signal = new AbortController().signal;
      const bytes = await requestBook(id, action, signal);
      expect(new TextDecoder().decode(bytes)).toBe("%PDF-1.7");
      expect(fetcher).toHaveBeenCalledWith(
        "/api/v1/bookshop/" + id + "/" + action + "/",
        {
          credentials: "same-origin",
          mode: "same-origin",
          cache: "no-store",
          redirect: "error",
          signal,
        },
      );
    },
  );
  it("rejects auth errors, unexpected responses and damaged payloads", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 403 }))
      .mockResolvedValueOnce(new Response("<html>"))
      .mockResolvedValueOnce(
        new Response("error", {
          headers: { "Content-Type": "application/pdf" },
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    for (const status of [403, 502, 502])
      await expect(requestBook(id, "read", signal)).rejects.toMatchObject({
        status,
      });
    expect(() => filePath("../../private", "read")).toThrow();
  });
  it("never contacts a private endpoint in a static export", async () => {
    vi.stubEnv("NEXT_PUBLIC_EDEN_PAGES", "true");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const pages = await import("./bookshop-access");
    await expect(
      pages.requestBook(id, "read", new AbortController().signal),
    ).rejects.toMatchObject({ status: 404 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
