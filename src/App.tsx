import { useEffect, useState } from "react";
import { Docs } from "./Docs";
import { FilePage } from "./FilePage";
import { Home } from "./Home";
import { Terms } from "./Terms";

export function navigate(to: string) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function usePath(): string {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  return path;
}

export function App() {
  const path = usePath();
  const parts = path.split("/").filter(Boolean);
  const page =
    parts[0] === "docs" ? (
      <Docs />
    ) : parts[0] === "terms" ? (
      <Terms />
    ) : parts.length === 2 ? (
      <FilePage id={decodeURIComponent(parts[0])} name={decodeURIComponent(parts[1])} />
    ) : parts.length === 0 ? (
      <Home />
    ) : (
      <Missing />
    );

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between gap-4">
        <a
          href="/"
          className="no-underline"
          onClick={(event) => {
            event.preventDefault();
            navigate("/");
          }}
        >
          <span className="font-serif text-3xl italic tracking-tight text-ink">tmpfiles</span>
          <span className="mt-0.5 block text-xs tracking-[0.14em] text-muted uppercase">
            tmpfiles.erbanku.com
          </span>
        </a>
        <nav className="flex gap-4 text-sm text-muted">
          <NavLink href="/docs">API</NavLink>
          <NavLink href="/terms">Terms</NavLink>
        </nav>
      </header>
      <main className="flex-1 py-10">{page}</main>
      <footer className="pb-4 text-sm text-muted">
        Files leave on their own. Nothing here asks for an account.
      </footer>
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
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
  return (
    <section>
      <h1 className="font-serif text-4xl text-ink">That page is not here.</h1>
      <p className="mt-3 text-muted">The upload desk is on the home page.</p>
    </section>
  );
}
