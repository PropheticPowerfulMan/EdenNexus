import {
  House,
  Info,
  GraduationCap,
  BookOpenText,
  Headphones,
  FolderKanban,
  Mail,
  MessagesSquare,
} from "lucide-react";

// The sidebar and the live manual use the same destinations in both editions.
export const publicSections = [
  { href: "/", icon: House, en: "Home", fr: "Accueil" },
  { href: "/about", icon: Info, en: "About Us", fr: "À propos" },
  { href: "/education", icon: GraduationCap, en: "Education", fr: "Éducation" },
  { href: "/publishing", icon: BookOpenText, en: "Publishing", fr: "Éditions" },
  { href: "/media", icon: Headphones, en: "Media", fr: "Médias" },
  { href: "/projects", icon: FolderKanban, en: "Projects", fr: "Projets" },
  { href: "/contact", icon: Mail, en: "Contact", fr: "Contact" },
  { href: "/forum", icon: MessagesSquare, en: "Forum", fr: "Forum" },
] as const;
