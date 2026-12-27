import { isPages, publicPath } from "./base-path";
export type Locale = "en" | "fr";
export type User = {
  can_manage_site?: boolean;
  id: string;
  email: string;
  display_name: string;
  locale: Locale;
  mfa_enabled?: boolean;
  mfa_enrollment_required?: boolean;
  must_change_password?: boolean;
  mfa_required_by_policy?: boolean;
};
export type Lesson = {
  id: string;
  title: string;
  title_fr: string;
  body: string;
  body_fr: string;
  position: number;
};
export type Course = {
  id: string;
  slug: string;
  title: string;
  title_fr: string;
  summary: string;
  summary_fr: string;
  category: string;
  level: string;
  duration_minutes: number;
  instructor_name: string;
  image_key: string;
  lessons: Lesson[];
  learning_path?: {
    eligible: boolean;
    prerequisite: Pick<Course, "slug" | "title" | "title_fr"> | null;
    next: Pick<Course, "slug" | "title" | "title_fr">[];
  };
  enrolled: boolean;
  completed_lesson_ids: string[];
  progress: number;
  certificate_id: string | null;
};
export type Resource = {
  id: string;
  author?: string;
  title: string;
  title_fr: string;
  description?: string;
  description_fr?: string;
  summary?: string;
  summary_fr?: string;
  kind?: string;
  license?: string;
  url?: string;
  body?: string;
  body_fr?: string;
};
export type HeritageArticle = {
  id: string;
  slug?: string;
  title: string;
  title_fr: string;
  summary?: string;
  summary_fr?: string;
  body: string;
  body_fr: string;
  year: number;
  source_title: string;
  source_url: string;
  classification?: string;
  evidence_type?: string;
  sources?: { title: string; url: string; citation?: string }[];
};
export type Page<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public requiresCode = false,
    public requiresEmailCode = false,
  ) {
    super(message);
  }
}
let pendingWrites = 0;
const listeners = new Set<() => void>();
export const hasPendingWrites = () => pendingWrites > 0;
export function subscribeToWrites(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function changeWrites(delta: number) {
  pendingWrites += delta;
  listeners.forEach((notify) => notify());
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const write = !["GET", "HEAD", "OPTIONS"].includes(
    (options.method || "GET").toUpperCase(),
  );
  if (write) changeWrites(1);
  try {
    return await request<T>(path, options);
  } finally {
    if (write) changeWrites(-1);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (isPages) {
    // No sessions, private records or writes on the public static origin.
    if ((options.method || "GET") !== "GET")
      throw new ApiError(405, "Public edition / Édition publique");
    const response = await fetch(publicPath("/catalog.json"), {
      credentials: "omit",
      signal: options.signal,
    });
    if (!response.ok)
      throw new ApiError(
        response.status,
        "Catalogue unavailable / Catalogue indisponible",
      );
    const catalog: Record<string, T> = await response.json();
    if (!Object.hasOwn(catalog, path))
      throw new ApiError(404, "Public edition / Édition publique");
    return catalog[path];
  }
  let csrf = "";
  if (options.method && !["GET", "HEAD", "OPTIONS"].includes(options.method)) {
    const res = await fetch("/api/v1/auth/csrf/", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok)
      throw new ApiError(
        res.status,
        "Unable to establish a secure session / Session sécurisée indisponible",
      );
    csrf = (await res.json()).csrfToken;
  }
  const res = await fetch("/api/v1" + path, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(csrf ? { "X-CSRFToken": csrf } : {}),
      ...options.headers,
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      String(
        data.detail ||
          Object.values(data).flat().join(" ") ||
          "Request failed / La demande a échoué",
      ),
      data.mfa_required === true,
      data.email_verification_required === true,
    );
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
export function localize(
  item: { title: string; title_fr?: string },
  locale: Locale,
) {
  return locale === "fr" && item.title_fr ? item.title_fr : item.title;
}
export function courseTone(course: Pick<Course, "category" | "image_key">) {
  const key = (course.image_key + " " + course.category).toLowerCase();
  return /heritage|history|kongo|africa/.test(key)
    ? "heritage"
    : /faith|discip|bible|scripture|leadership/.test(key)
      ? "faith"
      : /teach|pedagog|education/.test(key)
        ? "teaching"
        : "research";
}
