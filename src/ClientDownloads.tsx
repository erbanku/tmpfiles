import { useLanguage } from "./i18n";
import { HOST } from "./lib/host";

const slug = HOST.endsWith(".voltbox.dev") ? "tmpfiles-voltbox" : "tmpfiles";

export function ClientDownloads({ instructions = false }: { instructions?: boolean }) {
  const { t } = useLanguage();
  return (
    <section id="integrations" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif text-2xl">{t("Upload from your device")}</h2>
        <span className="text-sm text-muted">{t("Permanent links · Use the website for files over 90 MB")}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          [
            "ShareX",
            "sxcu",
            "Windows",
            "ShareX",
            "Double-click the .sxcu file and confirm the import. Select tmpfiles as the custom uploader for images, text or files in ShareX. Enable copying the URL after upload.",
          ],
          [
            "Apple Shortcuts",
            "shortcut",
            "iPhone · iPad · Mac",
            "Shortcuts",
            "Open the signed file and tap Add Shortcut. Share a file with the shortcut or run it to select a file. Allow access to this site when prompted. The shortcut copies the direct links.",
          ],
        ].map(([name, extension, platform, folder, help]) => (
          <div key={extension} className="min-w-0">
            <a
              className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-ink no-underline transition-colors hover:border-pine/50 hover:bg-paper-deep/50"
              href={`/${folder}/${slug}.${extension}`}
              download
            >
              <span>
                <span className="block font-serif text-xl">{name}</span>
                <span className="block text-sm text-muted">
                  {platform} · .{extension}
                </span>
              </span>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pine/5 text-pine group-hover:bg-pine/10">
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                </svg>
              </span>
            </a>
            {instructions && <p className="mt-3 text-base text-muted">{t(help)}</p>}
          </div>
        ))}
      </div>
      {!instructions && (
        <a className="inline-block text-sm text-pine underline underline-offset-4" href="/docs#integrations">
          {t("Setup instructions")}
        </a>
      )}
    </section>
  );
}
