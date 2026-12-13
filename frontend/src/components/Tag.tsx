import type { ReactNode } from "react";

export type TagIntent = "success" | "warning" | "danger" | "muted" | "default";

export function Tag({
  intent = "default",
  icon,
  children,
}: {
  intent?: TagIntent;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className={`tag tag-${intent}`}>
      {icon}
      {children}
    </span>
  );
}

export function CheckCircleIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M6.4 10.2 8.7 12.4 13.6 7.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PaidTag({ children = "Paid" }: { children?: ReactNode }) {
  return (
    <Tag intent="success" icon={<CheckCircleIcon />}>
      {children}
    </Tag>
  );
}
