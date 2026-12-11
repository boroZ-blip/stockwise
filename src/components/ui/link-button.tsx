import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { buttonClasses, type ButtonHeight } from "@/components/ui/button";

type Variant = "primary" | "secondary" | "ghost";

/**
 * A navigation action that looks like a button (SW-UIX-28).
 *
 * The visual recipe is the shared one in `buttonClasses`, so a link and a
 * `Button` at the same level cannot drift in height, radius or hover state.
 * The element stays an `<a>`: navigation is a link, not a button, and it keeps
 * `href`, middle-click and the browser's own focus order.
 *
 * `compact` (44 px) is for actions that sit inside a row or a card; the default
 * 54 px is the screen call to action.
 */
export function LinkButton({
  href,
  children,
  variant = "primary",
  height = "default",
  className = "",
  ...rest
}: Omit<ComponentPropsWithoutRef<typeof Link>, "href" | "className" | "children"> & {
  href: string;
  children: ReactNode;
  variant?: Variant;
  height?: ButtonHeight;
  className?: string;
}) {
  return (
    <Link href={href} className={buttonClasses(variant, className, height)} {...rest}>
      {children}
    </Link>
  );
}
