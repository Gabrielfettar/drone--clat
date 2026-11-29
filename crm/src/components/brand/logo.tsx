import Image from "next/image";
import { cn } from "@/lib/utils";

export function Logo({ className, size = 28, subtitle = "CRM commercial" }: { className?: string; size?: number; subtitle?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Image
        src="/brand/mark.svg"
        alt="Drone Éclat"
        width={size}
        height={size}
        className="drop-shadow-[0_0_18px_rgba(0,145,235,0.35)]"
        priority
        unoptimized
      />
      <div className="flex flex-col leading-none">
        <span className="font-display text-base font-extrabold tracking-tight">DRONE ÉCLAT</span>
        <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-gold-500">
          {subtitle}
        </span>
      </div>
    </div>
  );
}
