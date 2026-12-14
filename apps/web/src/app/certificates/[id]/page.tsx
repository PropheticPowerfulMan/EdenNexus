// Certificate identifiers must never be enumerated in the public export.
export function generateStaticParams() {
  return process.env.EDEN_PAGES === "true" ? [{ id: "guide" }] : [];
}
export { default } from "../../page";
