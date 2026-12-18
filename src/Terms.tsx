export function Terms() {
  return (
    <article className="max-w-xl space-y-4 text-ink">
      <h1 className="font-serif text-5xl">Terms</h1>
      <p>tmpfiles stores a file until the time you set, then deletes it. If you do not set a time, that is 15 minutes. The shortest time is 1 minute and the longest is 7 days. Each file can be 100 MB.</p>
      <p>You keep ownership of what you upload. The service only stores and serves it until it expires, or until you delete it with the token from the upload response.</p>
      <p>Do not upload malware, anything you do not have the right to share, or material that is illegal to host. Files that break that can be removed before they expire.</p>
      <p>There is no account. A link is enough to download a file, so only share it with people who should have it.</p>
      <p>
        Questions and reports: <a className="text-pine" href="mailto:opensource@erbanku.com">opensource@erbanku.com</a>
      </p>
    </article>
  );
}
