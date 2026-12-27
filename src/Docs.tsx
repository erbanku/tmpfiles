import { ClientDownloads } from "./ClientDownloads";
import { CopyBlock } from "./Copy";
import { useLanguage } from "./i18n";
import { AgentSetup } from "./AgentSetup";
import { multipartGuide } from "./lib/transfer";
import { ORIGIN } from "./lib/host";

export function Docs() {
  const { lang, t } = useLanguage();
  return (
    <article className="space-y-8 text-ink [&_section>button]:mt-3">
      <header>
        <h1 className="font-serif text-5xl">API</h1>
        <p className="mt-3 text-muted">{t("One upload endpoint. No account.")}</p>
      </header>
      <AgentSetup />
      <ClientDownloads instructions />
      <section>
        <h2 className="font-serif text-2xl">{t("Upload")}</h2>
        <CopyBlock
          wrap
          label={t("Copy curl command")}
        >{`curl ${ORIGIN}/api/v1/upload/ --upload-file notes.pdf`}</CopyBlock>
        <p className="mt-3 text-base text-muted">
          {t(
            'That keeps the file for 1 hour. Pass expire in seconds, from 60 to 2592000, or use a duration like 30d. Open /7d, /30d or /permanent to preset the form. Permanent uploads use expire=permanent. Permanent expiry fields return null. The trailing slash lets curl carry the file name on the path. Multipart works too: -F "file=@notes.pdf" in any field name.',
          )}
        </p>
        <CopyBlock wrap label={t("Copy curl command")}>{`curl -F "file=@notes.pdf" -F "expire=7200" \\
  ${ORIGIN}/api/v1/upload`}</CopyBlock>
        <p className="mt-3 text-base text-muted">
          {t(
            "Repeat -F to send up to 20 files in one request. With more than one file, data in the json reply is an array. A request body stops at 100 MB, so send larger files one at a time.",
          )}
        </p>
        <CopyBlock wrap label={t("Copy curl command")}>{`curl -F "file=@a.pdf" -F "file=@b.png" \\
  ${ORIGIN}/api/v1/upload`}</CopyBlock>
      </section>
      <section>
        <h2 className="font-serif text-2xl">{t("Large files")}</h2>
        <p className="mt-2 break-words text-base text-muted">{multipartGuide(lang)}</p>
      </section>
      <section>
        <h2 className="font-serif text-2xl">{t("Response")}</h2>
        <p className="mt-2 text-base text-muted">
          {t(
            "New file IDs contain 16 random lowercase hexadecimal characters. Download with /d/:id or /d/:id/:name. Existing links remain valid. Use anonymize=1 to replace the filename. Anyone with a link can extend an active file via POST /api/v1/files/:id/extend with a JSON expire value such as 7d or permanent. The lifetime starts from now and can only increase.",
          )}
        </p>
        <p className="mt-2 text-base text-muted">
          {t("curl and wget get a plain text reply. Send accept: application/json or add ?json for this json:")}
        </p>
        <CopyBlock wrap light label={t("Copy response")}>{`{
  "status": "success",
  "data": {
    "url": "${ORIGIN}/{id}",
    "download": "${ORIGIN}/d/{id}",
    "expires": "2026-11-24T13:00:00.000Z",
    "expires_in": 3600,
    "delete_url": "${ORIGIN}/api/v1/files/{id}?token=..."
  }
}`}</CopyBlock>
      </section>
      <section>
        <h2 className="font-serif text-2xl">{t("A link instead of a file")}</h2>
        <CopyBlock wrap label={t("Copy curl command")}>{`curl -F "url=https://example.com/diagram.png" -F "expire=1h" \\
  ${ORIGIN}/api/v1/upload`}</CopyBlock>
        <p className="mt-3 text-base text-muted">
          {t("expire may also be 30m, 12h, 2d, or a clock time. Private addresses are refused.")}
        </p>
      </section>
      <section>
        <h2 className="font-serif text-2xl">Telegram</h2>
        <p className="mt-2 text-base text-muted">
          {t(
            "Send the bot a file. /expire shows your default. /expire 4h changes it. /expire default returns to 1 hour. A caption of 45m applies once. Telegram itself stops at 20 MB.",
          )}
        </p>
      </section>
    </article>
  );
}
