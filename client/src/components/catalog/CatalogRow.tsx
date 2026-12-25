import type { ComponentPropsWithoutRef } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import "./catalog-row.css";

type RowProps = Omit<ComponentPropsWithoutRef<"button">, "children" | "title"> & {
  icon: LucideIcon;
  title: string;
  detail?: string;
};

// The title and description have distinct type roles, even though the entire row is tappable.
export function CatalogRow({ icon: Icon, title, detail, className, ...button }: RowProps) {
  return <button type="button" className={`catalog-row ${className ?? ""}`} {...button}>
    <span className="catalog-row__icon"><Icon aria-hidden size={22} strokeWidth={1.8}/></span>
    <span className="catalog-row__copy">
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
    </span>
    <ChevronRight aria-hidden size={18} strokeWidth={2}/>
  </button>;
}
