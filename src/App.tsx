import { splitLocalePath, withLocalePrefix } from "./lib/locale";
import { AgentPage } from "./AgentSetup";
import { Language, LocalePicker, useLanguage, usePreference } from "./i18n";
import { useSyncExternalStore } from "react";
import { Docs } from "./Docs";
import { FilePage } from "./FilePage";
import { parseExpire } from "./lib/expire";
import { Home } from "./Home";
import { Terms } from "./Terms";
import { HOST } from "./lib/host";

export function navigate(to: string, state: { deleteToken?: string } = {}) {
  window.history.pushState(state, "", withLocalePrefix(splitLocalePath(window.location.pathname).prefix, to));
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function subscribeToLocation(sync: () => void) {
  window.addEventListener("popstate", sync);
  window.addEventListener("pageshow", sync);
  return () => {
    window.removeEventListener("popstate", sync);
    window.removeEventListener("pageshow", sync);
  };
}

function locationSnapshot() {
  return window.location.origin + window.location.pathname + window.location.search;
}

export function App() {
  const location = useSyncExternalStore(subscribeToLocation, locationSnapshot);
  const { pathname, search } = new URL(location);
  const route = splitLocalePath(pathname);
  const preference = usePreference(pathname, search, route.locale);
  return (
    <Language.Provider value={preference.lang}>
      <Layout preference={preference} route={route} />
    </Language.Provider>
  );
}
function Layout({ preference, route }: { preference: ReturnType<typeof usePreference>; route: ReturnType<typeof splitLocalePath> }) {
  const { t } = useLanguage();
  const { path, prefix } = route;
  const parts = path.split("/").filter(Boolean);
  const lifetime = parseExpire(parts[0]);
  const page =
    path === "/agents.md" ? (
      <AgentPage />
    ) : parts[0] === "docs" ? (
      <Docs />
    ) : parts[0] === "terms" ? (
      <Terms />
    ) : parts.length === 1 && /^(?:[0-9a-f]{16}|\d{13})$/.test(parts[0]) ? (
      <FilePage key={path} id={parts[0]} />
    ) : parts.length === 2 ? (
      <FilePage key={path} id={decodeURIComponent(parts[0])} />
    ) : parts.length <= 1 &&
      "seconds" in lifetime &&
      (!parts.length || /^(permanent|never|\d+[smhd])$/i.test(parts[0])) ? (
      <Home key={path} initial={lifetime.seconds} />
    ) : (
      <Missing />
    );

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <a
          href={withLocalePrefix(prefix, "/")}
          className="no-underline"
          onClick={(event) => {
            event.preventDefault();
            navigate("/");
          }}
        >
          <span className="wordmark font-serif text-4xl italic text-ink sm:text-5xl">tmpfiles</span>
        </a>
        <nav className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2 text-sm text-muted sm:gap-x-4 min-[455px]:w-auto">
          <NavLink href="/docs" prefix={prefix}>API</NavLink>
          <NavLink href="/terms" prefix={prefix}>{t("Terms of Service")}</NavLink>
          <LocalePicker {...preference} />
        </nav>
      </header>
      <main className={path === "/terms" ? "flex flex-1 items-center py-4" : "flex-1 pt-3 pb-10"}>{page}</main>
      <footer className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-4 text-sm text-muted">
        <span>{t("No account needed. Save your delete link for later. Made with ♥ by Ryan.")}</span>
        <span className="shrink-0 lowercase">{HOST}</span>
      </footer>
    </div>
  );
}

function NavLink({ href, prefix, children }: { href: string; prefix: string; children: string }) {
  return (
    <a
      href={withLocalePrefix(prefix, href)}
      className="text-muted no-underline hover:text-ink"
      onClick={(event) => {
        event.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}

function Missing() {
  const { t } = useLanguage();
  return (
    <section>
      <h1 className="font-serif text-4xl text-ink">{t("That page is not here.")}</h1>
      <p className="mt-3 text-muted">{t("The upload desk is on the home page.")}</p>
    </section>
  );
}
