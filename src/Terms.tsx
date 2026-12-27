import { useLanguage } from "./i18n";

const sections = [
  [
    "File storage",
    "tmpfiles stores a file until the time you set, then deletes it. If you do not set a time, that is 1 hour. The shortest time is 1 minute and the longest is 30 days. Permanent uploads stay until deleted. Each file can be 3 GB.",
  ],
  [
    "Access and sharing",
    "There is no account. A link is enough to download a file, so only share it with people who should have it.",
  ],
  [
    "Ownership and deletion",
    "You keep ownership of what you upload. Anyone with the link can extend storage, including making the file permanent. Only the delete token from the upload response lets you delete it.",
  ],
  [
    "Acceptable use",
    "Do not upload malware, anything you do not have the right to share, or material that is illegal to host. Files that break that can be removed before they expire.",
  ],
  [
    "Disclaimer",
    "tmpfiles is provided “as is” and “as available,” without warranties. To the extent permitted by law, we are not liable for lost or corrupted files, service interruptions, or misuse by third parties. Keep a backup of important files.",
  ],
] as const;

export function Terms() {
  const { t } = useLanguage();
  return (
    <article className="mx-auto w-full max-w-[58rem] py-6 text-ink sm:py-10">
      <h1 className="mb-6 font-serif text-4xl leading-tight tracking-tight sm:mb-9 sm:text-5xl">
        {t("Terms of Service")}
      </h1>
      <div className="divide-y divide-line border-y border-line">
        {sections.map(([title, body]) => (
          <section key={title} className="terms-row">
            <h2>{t(title)}</h2>
            <p className="leading-relaxed">{t(body)}</p>
          </section>
        ))}
        <section className="terms-row">
          <h2>{t("Questions and reports")}</h2>
          <button
            type="button"
            className="w-fit cursor-pointer text-pine underline decoration-pine/40 underline-offset-4 hover:decoration-pine"
            onClick={() => {
              // Decode on demand to keep the address out of plaintext scans of the bundle.
              window.location.href = "mailto:" + atob("b3BlbnNvdXJjZUBlcmJhbmt1LmNvbQ==");
            }}
          >
            {t("Contact me")}
          </button>
        </section>
      </div>
    </article>
  );
}
