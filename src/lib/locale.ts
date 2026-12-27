const prefixes = { en: "en", it: "it", de: "de", ug: "ug", cn: "zh-CN" } as const;
export type Locale = (typeof prefixes)[keyof typeof prefixes];

export function isLocale(value: string | null): value is Locale {
  return value === "en" || value === "it" || value === "de" || value === "ug" || value === "zh-CN";
}

export function splitLocalePath(path: string) {
  const match = /^\/(en|it|de|ug|cn)(?=\/|$)/.exec(path);
  const prefix = match?.[0] ?? "";
  const locale = match ? prefixes[match[1] as keyof typeof prefixes] : undefined;
  return { prefix, locale, path: path.slice(prefix.length) || "/" };
}

export function withLocalePrefix(prefix: string, path: string) {
  return prefix && path === "/" ? prefix : prefix + path;
}

export function localePrefix(locale: Locale) {
  return "/" + (locale === "zh-CN" ? "cn" : locale);
}
