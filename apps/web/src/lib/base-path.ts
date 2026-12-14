/** Next's Link applies basePath to routes. Native URL consumers need this helper. */
export const isPages = process.env.NEXT_PUBLIC_EDEN_PAGES === "true";
export function publicPath(path: string) {
  return (process.env.NEXT_PUBLIC_BASE_PATH || "") + path;
}
