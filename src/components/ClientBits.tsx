"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          window.prompt("Copy this:", text);
        }
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

/** A submit button that asks for confirmation first. */
export function ConfirmButton({
  message,
  children,
  className = "btn btn-sm btn-danger",
}: {
  message: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

/** Sets every unmarked (or every) radio in the roster to "present". */
export function MarkAllPresent({ formId }: { formId: string }) {
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={() => {
        const form = document.getElementById(formId);
        form?.querySelectorAll<HTMLInputElement>("input.p").forEach((r) => {
          const group = form.querySelectorAll<HTMLInputElement>(`input[name="${r.name}"]:checked`);
          if (group.length === 0) r.checked = true;
        });
      }}
    >
      Mark unmarked as present
    </button>
  );
}
