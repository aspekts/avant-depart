import Image from "next/image";
import type { ReactNode } from "react";
import type { Pose } from "@/lib/decision-view";

export function Dispatcher({ pose }: { pose: Pose }) {
  return <Image className="dispatcher" src={`/dispatcher/${pose}.png`} alt="" unoptimized
    width={512} height={512} loading="eager" />;
}

function OwnerMark({ name }: { name?: string }) {
  const parts = name?.trim().split(/\s+/) ?? [];
  if (parts.length > 1) {
    return <span aria-hidden="true" className="person-mark">{(parts[0][0] + parts[parts.length - 1][0]).toUpperCase()}</span>;
  }
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 7 0 0 1 16 0" />
    </svg>
  );
}

export function DecisionPanel({ pose, title, owner, technician, question, children }: {
  technician?: string;
  pose: Pose; title: string; owner: string; question: string; children: ReactNode;
}) {
  return (
    <section className="decision-panel" aria-label={title}>
      <h2>{title}</h2>
      <Dispatcher pose={pose} />
      <div className="decision-copy" aria-live="polite" aria-atomic="true">
        <p className="eyebrow action-owner">
          <OwnerMark name={technician} />
          <span>{technician && `${technician} · `}{owner}</span>
        </p>
        <p>{question}</p>
      </div>
      <div className="decision-actions">{children}</div>
    </section>
  );
}

export function Slot({ caption, date, time, name, status, note, mark }: {
  caption?: string; date: string; time: string; name: string; status: string; note: string;
  mark: "blocked" | "held" | "offered" | "removed" | "pending";
}) {
  return (
    <article className="slot" data-mark={mark}>
      {caption && <p className="slot-caption">{caption}</p>}
      <h3>{date}</h3>
      <p className="slot-time">{time.replace(/\s/g, "")}</p>
      <div className="slot-party">
        <strong>{name}</strong>
        <span><i aria-hidden="true" />{status}</span>
      </div>
      <p className="slot-note">{note}</p>
    </article>
  );
}
