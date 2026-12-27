import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { messages } from "./messages";

import { isLocale, localePrefix, splitLocalePath, withLocalePrefix, type Locale } from "./lib/locale";
import { germanMessages } from "./messages.de";

import { uyghurMessages } from "./messages.ug";

export type { Locale } from "./lib/locale";
type Choice = Locale | "auto";
const key = "tmpfiles.language";
export const Language = createContext<Locale>("en");
export function preferred(languages: readonly string[]): Locale {
  for (const language of languages) {
    const tag = language.toLowerCase().split("-")[0];
    if (tag === "zh") return "zh-CN";
    if (isLocale(tag)) return tag;
  }
  return "en";
}
export function usePreference(pathname: string, search: string, forced?: Locale) {
  const [choice, setChoice] = useState<Choice>(() => {
    try {
      const v = localStorage.getItem(key);
      if (isLocale(v)) return v;
    } catch {}
    return "auto";
  });
  const [system, setSystem] = useState(() => preferred(navigator.languages));
  useEffect(() => {
    const sync = () => setSystem(preferred(navigator.languages));
    window.addEventListener("languagechange", sync);
    return () => window.removeEventListener("languagechange", sync);
  }, []);
  const override = pathname === "/agents.md" ? new URLSearchParams(search).get("lang") : null;
  const lang = forced ?? (isLocale(override) ? override : choice === "auto" ? system : choice);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ug" ? "rtl" : "ltr";
  }, [lang]);
  function change(value: Choice) {
    if (forced) {
      const { path } = splitLocalePath(location.pathname);
      const prefix = value === "auto" ? "" : localePrefix(value);
      history.pushState(history.state, "", withLocalePrefix(prefix, path) + location.search + location.hash);
      setChoice(current => value === "auto" ? "auto" : current);
      if (value === "auto") {
        try { localStorage.removeItem(key); } catch {}
      }
      window.dispatchEvent(new PopStateEvent("popstate"));
      return;
    }
    if (location.pathname === "/agents.md") {
      history.replaceState(history.state, "", "/agents.md" + (value !== "auto" && value !== "en" ? "?lang=" + value : "") + location.hash);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    setChoice(value);
    try {
      if (value === "auto") localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {}
  }
  return { lang, choice: forced ?? (isLocale(override) ? override : choice), change };
}
export function translate(lang: Locale, key: string, values: Record<string, string | number> = {}) {
  const dictionary = lang === "ug" ? uyghurMessages : lang === "de" ? germanMessages : undefined;
  const text = dictionary
    ? Object.hasOwn(dictionary, key) ? dictionary[key] : key
    : lang === "en" || !Object.hasOwn(messages, key) ? key : messages[key][lang === "it" ? 1 : 0];
  return text.replace(/\{(\w+)\}/g, (token, k) => String(values[k] ?? token));
}
const unitLabels = { d: "days", h: "hours", m: "minutes", s: "seconds" };

export function localizedDuration(lang: Locale, s: string, long = false) {
  // Some browsers fall back to English for Uyghur Intl units.
  if (lang === "ug") {
    return s.replace(/(\d+)([dhms])/g, (_, n, u: keyof typeof unitLabels) =>
      `${n} ${translate(lang, unitLabels[u])}`,
    );
  }
  return s.replace(/(\d+)([dhms])/g, (_, n, u) =>
    long
      ? new Intl.NumberFormat(lang, {
          style: "unit",
          unit: ({ d: "day", h: "hour", m: "minute", s: "second" } as Record<string, string>)[u],
          unitDisplay: "long",
        }).format(Number(n))
      : n +
        (
          { d: ["d", "天", "g"], h: ["h", "小时", "h"], m: ["m", "分钟", "min"], s: ["s", "秒", "s"] } as Record<
            string,
            string[]
          >
        )[u][lang === "en" || lang === "de" ? 0 : lang === "it" ? 2 : 1],
  );
}

export function useLanguage() {
  const lang = useContext(Language);
  const t = translate.bind(null, lang);
  const duration = localizedDuration.bind(null, lang);
  return { lang, t, duration };
}
export function LocalePicker({ choice, change }: ReturnType<typeof usePreference>) {
  const { t } = useLanguage();
  const labels = { auto: t("Auto"), en: "English", "zh-CN": "简体中文", it: "Italiano", de: "Deutsch", ug: "ئۇيغۇرچە" };
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionsId = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!picker.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div
      ref={picker}
      className="relative shrink-0"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`${t("Language")}: ${labels[choice]}`}
        aria-expanded={open}
        aria-controls={optionsId}
        className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-line bg-card px-3 py-1 text-sm"
        onClick={() => setOpen(current => !current)}
      >
        {labels[choice]}
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" className={open ? "rotate-180" : undefined}>
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div
        id={optionsId}
        hidden={!open}
        className="absolute top-full end-0 z-20 mt-1.5 min-w-full rounded-xl border border-line bg-card p-1 text-ink shadow-lg"
      >
        {Object.entries(labels).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === choice}
            className={`block w-full rounded-lg px-3 py-2 text-start whitespace-nowrap ${value === choice ? "bg-ink text-paper" : "hover:bg-paper-deep"}`}
            onClick={() => {
              change(value as Choice);
              setOpen(false);
              trigger.current?.focus();
            }}
          >
            <bdi lang={value === "auto" ? undefined : value}>{label}</bdi>
          </button>
        ))}
      </div>
    </div>
  );
}
