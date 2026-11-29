"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Calendar, User2, Circle, CheckCircle2, AlertTriangle } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { TASK_PRIORITY_META, TASK_STATUS_META } from "@/lib/constants";
import { formatDate, fromNow, initialsOf, isOverdue } from "@/lib/utils";

type Task = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  dueAt?: string | Date | null;
  lead?: { id: string; firstName: string; lastName: string } | null;
  owner?: { name?: string | null; image?: string | null } | null;
};

export function TaskRow({ task }: { task: Task }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const done = task.status === "DONE";
  const overdue = !done && task.dueAt && isOverdue(task.dueAt);
  const priority = TASK_PRIORITY_META[task.priority as keyof typeof TASK_PRIORITY_META];

  async function toggle() {
    setBusy(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: done ? "TODO" : "DONE" }),
      });
      if (!res.ok) throw new Error();
      toast.success(done ? "Tâche rouverte" : "Tâche terminée");
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`group flex items-start gap-3 rounded-lg border border-black/5 bg-black/[0.02] p-3 transition-colors hover:bg-black/[0.04] ${
        overdue ? "ring-1 ring-rose-500/30" : ""
      }`}
    >
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className="mt-0.5 transition-transform hover:scale-110"
        aria-label={done ? "Reopen task" : "Mark task done"}
      >
        {done ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        ) : (
          <Circle className="h-4 w-4 text-muted-foreground" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className={`text-sm font-medium ${done ? "line-through text-muted-foreground" : ""}`}>
            {task.title}
          </p>
          <div className="flex items-center gap-2">
            {overdue && (
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-rose-500/30">
                <AlertTriangle className="h-3 w-3" /> Overdue
              </span>
            )}
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${priority?.color}`}>
              {priority?.label}
            </span>
          </div>
        </div>
        {task.description && (
          <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{task.description}</p>
        )}
        <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
          {task.dueAt && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {formatDate(task.dueAt)} ({fromNow(task.dueAt)})
            </span>
          )}
          {task.lead && (
            <Link
              href={`/leads/${task.lead.id}`}
              className="inline-flex items-center gap-1 hover:text-gold-600"
            >
              <User2 className="h-3 w-3" />
              {task.lead.firstName} {task.lead.lastName}
            </Link>
          )}
          {task.owner && (
            <div className="ml-auto flex items-center gap-1.5">
              <Avatar className="h-5 w-5">
                {task.owner.image && <AvatarImage src={task.owner.image} />}
                <AvatarFallback className="text-[9px] bg-secondary">{initialsOf(task.owner.name)}</AvatarFallback>
              </Avatar>
              <span>{task.owner.name}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
