import React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { clsx } from "clsx";

const styles = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 h-11 font-medium transition-colors disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-zinc-900 text-white hover:bg-zinc-700",
        outline: "border bg-white text-zinc-900 hover:bg-zinc-50",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
type Props = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof styles> & { asChild?: boolean };
export function Button({ className, variant, asChild, ...props }: Props) {
  const El = asChild ? Slot : "button";
  return <El className={twMerge(clsx(styles({ variant }), className))} {...props} />;
}
