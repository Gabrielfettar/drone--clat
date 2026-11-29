"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LeadsPagination({
  total,
  page,
  pageSize,
}: {
  total: number;
  page: number;
  pageSize: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const last = Math.max(1, Math.ceil(total / pageSize));
  const [inputValue, setInputValue] = React.useState(String(page));

  React.useEffect(() => {
    setInputValue(String(page));
  }, [page]);

  const buildUrl = (p: number) => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.set("page", String(p));
    return `${pathname}?${sp.toString()}`;
  };

  const go = (p: number) => {
    if (Number.isNaN(p)) return;
    const safe = Math.max(1, Math.min(last, p));
    router.push(buildUrl(safe));
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => go(page - 1)}
      >
        Précédent
      </Button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(Number(inputValue));
        }}
        className="flex items-center gap-1.5"
      >
        <Input
          type="number"
          min={1}
          max={last}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          className="h-8 w-16 text-center"
          aria-label="Numéro de page"
        />
        <span className="text-muted-foreground text-sm">/ {last}</span>
      </form>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= last}
        onClick={() => go(page + 1)}
      >
        Suivant
      </Button>
    </div>
  );
}
