"use client";

import { useId, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";

type Props = Omit<ComponentProps<"input">, "type" | "id"> & {
  label: string;
  tr: (en: string, fr: string) => string;
};

export function PasswordField({ label, tr, ...props }: Props) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = visible ? tr("Hide", "Masquer") : tr("Show", "Afficher");
  return (
    <div className="uf-password">
      <label htmlFor={id}>{label}</label>
      <div>
        <input {...props} id={id} type={visible ? "text" : "password"} />
        <button type="button" aria-controls={id} aria-label={action} aria-describedby={id+"-hint"}
          onClick={() => setVisible(value => !value)}>
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
      <span hidden id={id+"-hint"}>{label}</span>
    </div>
  );
}
