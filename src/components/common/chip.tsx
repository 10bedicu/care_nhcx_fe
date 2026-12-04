import { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * A removable `Badge` (`onClose`) whose label may wrap, for chips of selected
 * codes with long display names.
 *
 * `Badge`'s close button is `aspect-square`, so its width is not known while
 * the badge resolves its own width. With a wrapping label the badge comes out
 * a few pixels too narrow: the label breaks onto a second line that the
 * one-line-high badge then clips. A fixed button width avoids that.
 */
export function Chip({ className, ...props }: ComponentProps<typeof Badge>) {
  return (
    <Badge
      className={cn(
        "max-w-full text-left whitespace-normal [&>button]:aspect-auto [&>button]:w-5",
        className,
      )}
      {...props}
    />
  );
}
