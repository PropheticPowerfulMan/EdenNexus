import { useQuery } from "@tanstack/react-query";
import { api, type Locale } from "@/lib/api";
import { isPages, publicPath } from "@/lib/base-path";

type Copy = Partial<
  Record<
    | "welcome"
    | "headline"
    | "emphasis"
    | "tagline"
    | "introduction"
    | "heroAlt"
    | "foundations"
    | "generations",
    string
  >
>;
type Content = Record<Locale, Copy> & {
  hero: string | null;
  logo: string | null;
};

export function useEditorial(locale: Locale) {
  const { data } = useQuery({
    queryKey: ["public-editorial"],
    queryFn: ({ signal }) => api<Content>("/editorial/", { signal }),
    enabled: !isPages,
    retry: false,
    staleTime: 60_000,
  });
  const media = (kind: "hero" | "logo", fallback: string) => {
    const url = data?.[kind];
    return url &&
      new RegExp("^/api/v1/editorial/" + kind + "/[a-f0-9]{64}\\.webp$").test(
        url,
      )
      ? url
      : publicPath(fallback);
  };
  return {
    copy: data?.[locale] ?? {},
    hero: media("hero", "/kingdom.webp"),
    logo: media("logo", "/logo.svg"),
  };
}
