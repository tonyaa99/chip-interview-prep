import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { useUi } from "./ui";

/** A collapsible sidebar section whose open/closed state is remembered. */
export function Section({
  id,
  title,
  defaultOpen = true,
  badge,
  children,
}: {
  id: string;
  title: string;
  defaultOpen?: boolean;
  /** Small status chip shown beside the title (e.g. an issue count). */
  badge?: ReactNode;
  children: ReactNode;
}) {
  const open = useUi((s) => s.sections[id] ?? defaultOpen);
  const setSection = useUi((s) => s.setSection);
  return (
    <section className="sec">
      <button className="sec-head" aria-expanded={open} aria-controls={`sec-${id}`} onClick={() => setSection(id, !open)}>
        <span className={`sec-chevron${open ? "" : " closed"}`}>
          <Icon name="chevron" size={14} />
        </span>
        <span className="sec-title">{title}</span>
        {badge}
      </button>
      {open && (
        <div className="sec-body" id={`sec-${id}`}>
          {children}
        </div>
      )}
    </section>
  );
}
