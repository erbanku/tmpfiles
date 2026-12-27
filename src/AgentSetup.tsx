import { splitLocalePath } from "./lib/locale";
import { useLanguage } from "./i18n";
import { CopyBlock, CopyButton } from "./Copy";
import { ORIGIN } from "./lib/host";
import { senderPrompt } from "./lib/transfer";

export function AgentSetup() {
  const { lang, t } = useLanguage();
  const { prefix } = splitLocalePath(location.pathname);
  return (
    <div
      className="flex flex-col items-start justify-between gap-3 rounded-2xl sm:flex-row sm:items-center border border-line bg-card px-4 py-3"
      id="agents"
    >
      <div>
        <a
          href={prefix ? prefix + "/agents.md" : lang === "en" ? "/agents.md" : "/agents.md?lang=" + lang}
          className="font-serif text-xl text-ink no-underline hover:underline"
        >
          {t("Want your AI agent to upload files?")}
        </a>
        <p className="mt-1 text-sm text-muted">
          {t("Copy the prompt and send it to your agent to set up file uploads.")}
        </p>
      </div>
      <CopyButton value={senderPrompt(ORIGIN, lang)} />
    </div>
  );
}

export function AgentPage() {
  const { lang, t } = useLanguage();
  const [route, policy, small, command, large, verify, share] = senderPrompt(ORIGIN, lang).split("\n");
  return (
    <article className="mx-auto max-w-3xl space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-serif text-3xl tracking-tight sm:text-4xl">agents.md</h1>
        <CopyButton value={senderPrompt(ORIGIN, lang)} />
      </div>
      <div className="divide-y divide-line rounded-3xl border border-line bg-card px-5 leading-relaxed break-words sm:px-8">
        <section className="space-y-3 py-6">
          <h2 className="font-serif text-2xl">{t("Transfer rules")}</h2>
          <p>{route}</p>
          <p>{policy}</p>
        </section>
        <section className="space-y-3 py-6">
          <h2 className="font-serif text-2xl">{t("Upload files")}</h2>
          <p>{small}</p>
          <CopyBlock wrap label={t("Copy curl command")}>
            {command}
          </CopyBlock>
          <p className="[overflow-wrap:anywhere]">{large}</p>
        </section>
        <section className="space-y-3 py-6">
          <h2 className="font-serif text-2xl">{t("Verify and share")}</h2>
          <p>{verify}</p>
          <p>{share}</p>
        </section>
      </div>
    </article>
  );
}
