import { readFileSync } from "node:fs";
import { join } from "node:path";

export function generateStaticParams() {
  if (process.env.EDEN_PAGES !== "true") return [];
  const data = JSON.parse(readFileSync(join(process.cwd(), "public", "catalog.json"), "utf8"));
  return data["/courses/"].results.map(({ slug }: { slug: string }) => ({ slug }));
}

export { default } from "../../page";
