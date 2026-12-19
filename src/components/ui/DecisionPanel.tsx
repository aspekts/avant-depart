import Image from "next/image";
import type { ReactNode } from "react";
import type { Pose } from "@/lib/decision-view";

export function Dispatcher({ pose }: { pose: Pose }) {
  return <Image className="dispatcher" src={`/dispatcher/${pose}.png`} alt="" unoptimized
    width={512} height={512} loading="eager" />;
}

export function DecisionPanel({ pose, title, owner, question, children }: {
  pose: Pose; title: string; owner: string; question: string; children: ReactNode;
}) {
  return (
    <section className="decision-panel" aria-label={title}>
      <h2>{title}</h2>
      <Dispatcher pose={pose} />
      <div className="decision-copy" aria-live="polite" aria-atomic="true">
        <p className="eyebrow">{owner}</p>
        <p>{question}</p>
      </div>
      <div className="decision-actions">{children}</div>
    </section>
  );
}

export function Slot({ date, time, name, status, note, mark }: {
  date: string; time: string; name: string; status: string; note: string;
  mark: "blocked" | "held" | "offered" | "removed" | "pending";
}) {
  return (
    <article className="slot" data-mark={mark}>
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
