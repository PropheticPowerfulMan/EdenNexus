import type { Locale } from "@/lib/api";
import { isPages } from "../lib/base-path";

export type Edition = {
  id: string;
  title: string;
  language: Locale;
  amount_minor: number;
  currency: string;
  pages: number;
  mode: "members" | "sandbox" | "stripe_test" | "stripe_live";
  access: "open" | "paid" | "member" | "preview" | null;
  free: boolean;
  listed: boolean;
};

// These are display rules only. Both PDF endpoints verify a fresh licence
// independently and refuse anonymous or suspended access on the server.
export function bookAction(book: Edition, signedIn: boolean, manager: boolean) {
  if (!signedIn) return "sign-in";
  switch (book.access) {
    case "paid":
      return "read";
    case "preview":
      return manager ? "read" : "unavailable";
    case "member":
      return book.free && book.listed ? "read" : "unavailable";
    case null:
    case "open":
      return book.listed &&
        !book.free &&
        book.amount_minor > 0 &&
        ["sandbox", "stripe_test", "stripe_live"].includes(book.mode)
        ? "buy"
        : "unavailable";
    default:
      return "unavailable";
  }
}

export type Tr = (en: string, fr: string) => string;

export class BookFailure extends Error {
  constructor(public readonly status: number) {
    super("PDF unavailable");
  }
}

export function bookError(error: unknown, tr: Tr) {
  if (error instanceof BookFailure) {
    switch (error.status) {
      case 401:
      case 403:
        return tr(
          "Sign in again to open this edition.",
          "Reconnectez-vous pour accéder à cette édition.",
        );
      case 404:
        return tr(
          "This edition is no longer available to this account.",
          "Cette édition n’est plus accessible à ce compte.",
        );
      case 429:
        return tr(
          "Please wait a minute before requesting another PDF.",
          "Patientez une minute avant de demander un autre PDF.",
        );
      case 503:
        return tr(
          "The book service is temporarily unavailable.",
          "Le service de livres est temporairement indisponible.",
        );
      case 415:
        return tr(
          "The built-in reader could not display this page. Try your device’s PDF reader.",
          "Cette page ne s’affiche pas dans le lecteur intégré. Essayez le lecteur PDF de votre appareil.",
        );
    }
  }
  return tr(
    "Check your connection and try again.",
    "Vérifiez votre connexion et réessayez.",
  );
}

export function filePath(id: string, action: "read" | "download") {
  if (isPages || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))
    throw new BookFailure(404);
  return "/api/v1/bookshop/" + id + "/" + action + "/";
}

// Keep the personalized document out of the query cache, persistent storage
// and the service worker. A finished file download is the only offline copy.
export async function requestBook(
  id: string,
  action: "read" | "download",
  signal: AbortSignal,
) {
  const response = await fetch(filePath(id, action), {
    credentials: "same-origin",
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
    signal,
  });
  if (!response.ok) throw new BookFailure(response.status);
  if (
    !/^application\/pdf(?:;|$)/i.test(
      response.headers.get("Content-Type") ?? "",
    )
  )
    throw new BookFailure(502);
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
    throw new BookFailure(502);
  return bytes;
}

export async function downloadBook(book: Edition, signal: AbortSignal) {
  const bytes = await requestBook(book.id, "download", signal);
  signal.throwIfAborted();
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "application/pdf" }),
  );
  link.href = url;
  const title = book.title
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .trim()
    .slice(0, 75);
  link.download =
    "UFALME-" + (title ? title + "-" : "") + book.id.slice(0, 8) + ".pdf";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Safari and slow devices may still be starting their save operation.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
