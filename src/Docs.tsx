import { ORIGIN } from "./lib/host";

export function Docs() {
  return (
    <article className="space-y-8 text-ink">
      <header>
        <h1 className="font-serif text-5xl">API</h1>
        <p className="mt-3 text-muted">One upload endpoint. No account.</p>
      </header>
      <section>
        <h2 className="font-serif text-2xl">Upload</h2>
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-ink px-4 py-4 text-sm text-paper">{`curl ${ORIGIN}/api/v1/upload/ --upload-file notes.pdf`}</pre>
        <p className="mt-3 text-sm text-muted">
          That keeps the file for 1 hour. Pass <code>expire</code> in seconds, from 60 to 604800. The trailing slash lets curl carry the file name on the path. Multipart works too: <code>-F "file=@notes.pdf"</code> in any field name.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-ink px-4 py-4 text-sm text-paper">{`curl -F "file=@notes.pdf" -F "expire=7200" \\
  ${ORIGIN}/api/v1/upload`}</pre>
        <p className="mt-3 text-sm text-muted">
          Repeat <code>-F</code> to send up to 20 files in one request. With more than one file, <code>data</code> in the json reply is an array. A request body stops at 100 MB, so send larger files one at a time.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-ink px-4 py-4 text-sm text-paper">{`curl -F "file=@a.pdf" -F "file=@b.png" \\
  ${ORIGIN}/api/v1/upload`}</pre>
      </section>
      <section>
        <h2 className="font-serif text-2xl">Response</h2>
        <p className="mt-2 text-sm text-muted">
          curl and wget get a plain text reply. Send <code>accept: application/json</code> or add <code>?json</code> for this json:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-paper-deep px-4 py-4 text-sm">{`{
  "status": "success",
  "data": {
    "url": "${ORIGIN}/{id}/{name}",
    "download": "${ORIGIN}/dl/{id}/{name}",
    "expires": "2026-11-24T13:00:00.000Z",
    "expires_in": 3600,
    "delete_url": "${ORIGIN}/api/v1/files/{id}?token=..."
  }
}`}</pre>
      </section>
      <section>
        <h2 className="font-serif text-2xl">A link instead of a file</h2>
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-ink px-4 py-4 text-sm text-paper">{`curl -F "url=https://example.com/diagram.png" -F "expire=1h" \\
  ${ORIGIN}/api/v1/upload`}</pre>
        <p className="mt-3 text-sm text-muted">
          <code>expire</code> may also be <code>30m</code>, <code>12h</code>, <code>2d</code>, or a clock time. Private addresses are refused.
        </p>
      </section>
      <section>
        <h2 className="font-serif text-2xl">Telegram</h2>
        <p className="mt-2 text-sm text-muted">
          Send the bot a file. <code>/expire</code> shows your default. <code>/expire 4h</code> changes it. <code>/expire default</code> returns to 1 hour. A caption of <code>45m</code> applies once. Telegram itself stops at 20 MB.
        </p>
      </section>
    </article>
  );
}
