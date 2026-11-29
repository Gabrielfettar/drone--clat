import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "bg-secondary text-secondary-foreground border border-black/5",
        gold: "bg-gold-500/15 text-gold-600 ring-1 ring-gold-500/30",
        emerald: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30",
        rose: "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30",
        sky: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30",
        violet: "bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30",
        outline: "border border-black/10 text-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
