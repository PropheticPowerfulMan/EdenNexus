// Only the verified project site and the owner's custom domain are deployment targets.
const domain = process.env.EDEN_PAGES_DOMAIN || "";
if (domain && domain !== "ufalmegroup.com")
  throw Error("Unexpected EDEN_PAGES_DOMAIN");
export const scope = domain ? "/" : "/EdenNexus/";
export const site = domain
  ? "https://ufalmegroup.com/"
  : "https://propheticpowerfulman.github.io/EdenNexus/";
