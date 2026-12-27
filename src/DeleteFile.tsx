import { useState } from "react";
import { useLanguage } from "./i18n";

export function DeleteFile({ name, remove }: { name: string; remove: () => Promise<void> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const label = t("Delete file");
  async function confirmDelete() {
    if (
      busy ||
      !window.confirm(t("Delete “{name}”? This file will be deleted immediately and cannot be restored.", { name }))
    )
      return;
    setBusy(true);
    try {
      await remove();
    } catch {
      window.alert(t("Delete failed."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={confirmDelete}
      className="ml-auto inline-flex size-10 cursor-pointer items-center justify-center self-center rounded-full text-muted/70 transition-colors hover:bg-danger/5 hover:text-danger focus-visible:text-danger disabled:opacity-40"
    >
      <svg
        aria-hidden="true"
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7" />
      </svg>
    </button>
  );
}
