"use client";
import { Download } from "lucide-react";
import type { Resource, Locale } from "@/lib/api";
import { citationRIS } from "@/lib/library";
import { Button } from "./ui/button";

export function Citation({ book, locale }: { book: Resource; locale: Locale }) {
  function download() {
    const file = new Blob([citationRIS(book, locale)], {
      type: "application/x-research-info-systems;charset=utf-8",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "eden-nexus-" + book.id + "-" + locale + ".ris";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Button type="button" variant="outline" onClick={download}>
      <Download size={16} aria-hidden="true" />
      {locale === "fr"
        ? "Exporter la référence (.ris)"
        : "Export citation (.ris)"}
    </Button>
  );
}
