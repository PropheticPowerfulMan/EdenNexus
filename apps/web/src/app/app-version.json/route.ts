export const dynamic = "force-static";

export function GET() {
  const version = process.env.NEXT_PUBLIC_EDEN_VERSION;
  if (!version || !/^[a-f0-9]{64}$/.test(version)) {
    throw new Error("Missing or invalid UFALME Group build version");
  }
  return Response.json({
    app: "eden-nexus",
    scope: process.env.NEXT_PUBLIC_EDEN_PAGES === "true" ? "/EdenNexus/" : "/",
    version,
  });
}
