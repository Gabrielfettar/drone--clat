"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type AdjacentItem = { id: string; name: string } | null;

export function ProspectNavigator({ type, currentId }: { type: "lead" | "company"; currentId: string }) {
  const searchParams = useSearchParams();
  const [prev, setPrev] = React.useState<AdjacentItem>(null);
  const [next, setNext] = React.useState<AdjacentItem>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const base = type === "lead" ? "/api/leads" : "/api/companies";
    const sp = new URLSearchParams();
    searchParams.forEach((value, key) => {
      if (["q", "status", "region", "sector", "page"].includes(key)) {
        sp.set(key, value);
      }
    });
    const url = `${base}/${currentId}/adjacent?${sp.toString()}`;
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((data) => {
        setPrev(data.prev ?? null);
        setNext(data.next ?? null);
      })
      .catch(() => {
        setPrev(null);
        setNext(null);
      })
      .finally(() => setLoading(false));
  }, [type, currentId, searchParams]);

  const buildHref = (id: string) => {
    const sp = new URLSearchParams();
    searchParams.forEach((value, key) => {
      if (["q", "status", "region", "sector", "page"].includes(key)) {
        sp.set(key, value);
      }
    });
    const suffix = sp.toString() ? `?${sp.toString()}` : "";
    return type === "lead" ? `/leads/${id}${suffix}` : `/companies/${id}${suffix}`;
  };

  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="outline" size="sm" disabled={!prev || loading}>
        <Link href={prev ? buildHref(prev.id) : "#"}>
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline ml-1">Précédent</span>
        </Link>
      </Button>
      <Button asChild variant="outline" size="sm" disabled={!next || loading}>
        <Link href={next ? buildHref(next.id) : "#"}>
          <span className="hidden sm:inline mr-1">Suivant</span>
          <ChevronRight className="h-4 w-4" />
        </Link>
      </Button>
    </div>
  );
}
