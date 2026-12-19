import React from "react";

export function PaperSheet({
  children,
  className = "",
  ...rest
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      {...rest}
      className={`rounded-[var(--radius-sheet)] border border-[var(--hairline)] bg-[var(--sheet)] p-5 ${className}`}
    >
      {children}
    </section>
  );
}

type ButtonTone = "primary" | "secondary" | "danger" | "quiet";

export function ActionButton({
  children,
  tone = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: ButtonTone;
}) {
  const styles: Record<ButtonTone, string> = {
    primary:
      "border border-[var(--workshop)] bg-[var(--workshop)] text-[var(--ink-on-workshop)] hover:bg-[var(--workshop-hover)]",
    secondary:
      "border border-[var(--hairline-strong)] bg-[var(--sheet)] text-[var(--ink)] hover:bg-[var(--inset)]",
    danger:
      "border border-[var(--refusal-border)] bg-[var(--refusal-bg)] text-[var(--refusal-ink)] hover:bg-[var(--refusal-hover)]",
    quiet:
      "border border-transparent bg-transparent text-[var(--ink-muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]",
  };

  return (
    <button
      type={props.type ?? "button"}
      {...props}
      className={`inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-wait aria-disabled:opacity-60 ${styles[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function StatusCallout({
  tone,
  title,
  children,
  role,
}: {
  tone: "verified" | "caution" | "refusal" | "neutral";
  title: string;
  children?: React.ReactNode;
  role?: "status" | "alert";
}) {
  const styles = {
    verified:
      "border-[var(--workshop-border)] bg-[var(--workshop-wash)] text-[var(--workshop)]",
    caution:
      "border-[var(--caution-border)] bg-[var(--caution-bg)] text-[var(--caution-ink)]",
    refusal:
      "border-[var(--refusal-border)] bg-[var(--refusal-bg)] text-[var(--refusal-ink)]",
    neutral:
      "border-[var(--hairline)] bg-[var(--inset)] text-[var(--ink)]",
  }[tone];

  return (
    <div role={role} className={`rounded-[var(--radius-control)] border p-3.5 text-sm ${styles}`}>
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-1 text-sm leading-relaxed opacity-95">{children}</div> : null}
    </div>
  );
}

export function KeyValueRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-[var(--hairline)] py-2 text-sm last:border-b-0">
      <span className="text-[var(--ink-muted)]">{label}</span>
      <span
        className={`font-medium text-[var(--ink)] ${
          mono ? "font-[family-name:var(--font-mono)] tabular-nums" : "tabular-nums"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
