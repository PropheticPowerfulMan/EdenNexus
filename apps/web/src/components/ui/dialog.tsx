"use client";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
export function Dialog({
  open,
  instant = false,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  instant?: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="dialog-overlay" data-instant={instant || undefined} />
        <D.Content className="dialog-content" data-instant={instant || undefined}>
          <D.Title>{title}</D.Title>
          <D.Description>{description}</D.Description>
          {children}
          <D.Close className="dialog-close" aria-label="Close / Fermer">
            <X size={20} />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
