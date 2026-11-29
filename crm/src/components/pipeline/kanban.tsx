"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from "@hello-pangea/dnd";
import { Briefcase, TrendingUp, Building2, User2 } from "lucide-react";
import { EditDealDialog } from "@/components/pipeline/edit-deal-dialog";
import { DEAL_STAGE_META, PIPELINE_STAGES } from "@/lib/constants";
import { formatCurrency, initialsOf } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { DealStage, TaskPriority, TaskStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const COLORS = [
  { value: "red", label: "Rouge", hex: "#ef4444" },
  { value: "orange", label: "Orange", hex: "#f97316" },
  { value: "blue", label: "Bleu", hex: "#3b82f6" },
  { value: "green", label: "Vert", hex: "#22c55e" },
  { value: "purple", label: "Violet", hex: "#a855f7" },
];
const ACTIONS = ["Relancer par email", "Répondre au mail", "Demander des photos", "Planifier la visite", "Chiffrer et envoyer le devis", "Relancer le devis", "Planifier le chantier"];
type DealTask = { id: string; title: string; description: string | null; dueAt: string | Date | null; priority: TaskPriority; status: TaskStatus };

type Deal = {
  id: string;
  title: string;
  value: number;
  stage: DealStage;
  probability: number;
  position: number;
  expectedCloseAt?: string | Date | null;
  color?: string | null;
  tasks?: DealTask[];
  lead?: { id: string; firstName: string; lastName: string } | null;
  company?: { id: string; name: string } | null;
  owner?: { name?: string | null; image?: string | null } | null;
};

export function Kanban({ initial, canEdit = false, canManageTasks = false }: { initial: Deal[]; canEdit?: boolean; canManageTasks?: boolean }) {
  const router = useRouter();
  const [deals, setDeals] = React.useState<Deal[]>(initial);
  React.useEffect(() => setDeals(initial), [initial]);

  const columns = React.useMemo(() => {
    const map: Record<DealStage, Deal[]> = {
      DISCOVERY: [], QUALIFIED: [], PROPOSAL: [], NEGOTIATION: [], WON: [], LOST: [],
    };
    deals.forEach((d) => map[d.stage].push(d));
    (Object.keys(map) as DealStage[]).forEach((k) =>
      map[k].sort((a, b) => a.position - b.position)
    );
    return map;
  }, [deals]);

  async function onDragEnd(result: DropResult) {
    const { source, destination, draggableId } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const from = source.droppableId as DealStage;
    const to = destination.droppableId as DealStage;

    const next = deals.slice();
    const moving = next.find((d) => d.id === draggableId);
    if (!moving) return;

    // Remove from source
    const sourceList = next
      .filter((d) => d.stage === from && d.id !== draggableId)
      .sort((a, b) => a.position - b.position);
    // Build destination list
    const destList = (from === to
      ? sourceList
      : next.filter((d) => d.stage === to).sort((a, b) => a.position - b.position)
    ).slice();
    destList.splice(destination.index, 0, { ...moving, stage: to });

    const updated = next.map((d) => {
      if (d.id === draggableId) {
        const newIdx = destList.findIndex((x) => x.id === draggableId);
        return { ...d, stage: to, position: newIdx };
      }
      const inDest = destList.find((x) => x.id === d.id);
      if (inDest) return { ...d, position: destList.findIndex((x) => x.id === d.id) };
      if (d.stage === from) {
        const sIdx = sourceList.findIndex((x) => x.id === d.id);
        if (sIdx >= 0) return { ...d, position: sIdx };
      }
      return d;
    });

    setDeals(updated);

    try {
      const res = await fetch(`/api/deals/${draggableId}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: to, position: destination.index }),
      });
      if (!res.ok) throw new Error();
      if (from !== to) toast.success(`Déplacé en ${DEAL_STAGE_META[to].label}`);
      router.refresh();
    } catch {
      toast.error("Échec du déplacement");
      setDeals(initial);
    }
  }

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {PIPELINE_STAGES.map((stage) => {
          const list = columns[stage];
          const total = list.reduce((s, d) => s + d.value, 0);
          const meta = DEAL_STAGE_META[stage];
          return (
            <div key={stage} className="w-[300px] shrink-0">
              <div className={`mb-2 flex items-center justify-between rounded-xl border bg-gradient-to-br p-3 ring-1 ring-black/5 ${meta.color} ${meta.accent}`}>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider">{meta.label}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {list.length} deals · {formatCurrency(total)}
                  </p>
                </div>
                <TrendingUp className="h-4 w-4 text-foreground/40" />
              </div>

              <Droppable droppableId={stage}>
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className={`min-h-[60vh] space-y-2 rounded-xl border p-2 transition-colors ${
                      snapshot.isDraggingOver
                        ? "border-gold-500/30 bg-gold-500/[0.04]"
                        : "border-dashed border-black/5 bg-black/[0.015]"
                    }`}
                  >
                    {list.map((deal, index) => (
                      <Draggable key={deal.id} draggableId={deal.id} index={index} isDragDisabled={!canEdit}>
                        {(p, s) => (
                          <div
                            ref={p.innerRef}
                            {...p.draggableProps}
                            {...p.dragHandleProps}
                            style={p.draggableProps.style}
                          >
                            <KanbanCard deal={deal} dragging={s.isDragging} canEdit={canEdit} canManageTasks={canManageTasks} />
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                    {list.length === 0 && !snapshot.isDraggingOver && (
                      <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-black/5 text-xs text-muted-foreground">
                        Drop here
                      </div>
                    )}
                  </div>
                )}
              </Droppable>
            </div>
          );
        })}
      </div>
    </DragDropContext>
  );
}

function KanbanCard({ deal, dragging = false, canEdit, canManageTasks }: { deal: Deal; dragging?: boolean; canEdit: boolean; canManageTasks: boolean }) {
  const personName = deal.lead
    ? `${deal.lead.firstName} ${deal.lead.lastName}`
    : deal.company?.name ?? "Sans contact";
  const hasLead = !!deal.lead;

  return (
    <motion.div
      whileHover={{ y: -1 }}
      style={deal.color ? { borderLeft: `4px solid ${COLORS.find((c) => c.value === deal.color)?.hex ?? "transparent"}` } : undefined}
      className={`group rounded-lg border bg-card/60 p-3 backdrop-blur-sm transition-shadow ${
        dragging
          ? "border-gold-500/40 shadow-2xl shadow-black/40 ring-2 ring-gold-500/40"
          : "border-black/5 hover:border-gold-500/20"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {hasLead ? (
            <Link
              href={`/leads/${deal.lead!.id}`}
              className="text-sm font-medium leading-tight group-hover:text-gold-600 line-clamp-2"
            >
              {deal.title}
            </Link>
          ) : (
            <span className="text-sm font-medium leading-tight line-clamp-2">{deal.title}</span>
          )}
          <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            {hasLead ? <User2 className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
            <span className="truncate">{personName}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canEdit && <EditDealDialog deal={deal} />}
          <Briefcase className="h-3.5 w-3.5 text-gold-500/60" />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <span className="text-sm font-semibold text-gold-600">{formatCurrency(deal.value)}</span>
        <Avatar className="h-5 w-5">
          {deal.owner?.image && <AvatarImage src={deal.owner.image} />}
          <AvatarFallback className="text-[8px] bg-secondary">
            {initialsOf(deal.owner?.name ?? "?")}
          </AvatarFallback>
        </Avatar>
      </div>

      <DealActions deal={deal} canEdit={canEdit} canManageTasks={canManageTasks} />

      <div className="mt-2 h-1 rounded-full bg-black/5">
        <div
          className="h-full rounded-full bg-gold-gradient"
          style={{ width: `${deal.probability}%` }}
        />
      </div>
    </motion.div>
  );
}

function DealActions({ deal, canEdit, canManageTasks }: { deal: Deal; canEdit: boolean; canManageTasks: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [dueAt, setDueAt] = React.useState("");
  const [priority, setPriority] = React.useState<TaskPriority>("MEDIUM");
  const tasks = deal.tasks ?? [];

  function reset() {
    setEditing(null); setTitle(""); setDescription(""); setDueAt(""); setPriority("MEDIUM");
  }

  async function save(url: string, method: string, body: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      router.refresh();
      return true;
    } catch {
      toast.error("Impossible d’enregistrer la modification");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-black/5 pt-2">
      <p className="text-[11px] font-medium text-muted-foreground">
        {tasks.length ? `${tasks.length} action${tasks.length > 1 ? "s" : ""} à effectuer` : "Aucune tâche en cours"}
      </p>
      {tasks.map((task) => {
        const overdue = task.dueAt && new Date(task.dueAt).getTime() < Date.now();
        return (
          <div key={task.id} className={`rounded-md border p-2 text-xs ${overdue ? "border-red-200 bg-red-50 text-red-800" : "border-black/5 bg-black/[0.02]"}`}>
            <div className="flex items-start gap-2">
              {canManageTasks && <button type="button" disabled={busy} aria-label={`Terminer : ${task.title}`} title="Marquer comme terminée" className="mt-0.5 h-4 w-4 shrink-0 rounded border border-current disabled:opacity-50" onClick={() => save(`/api/tasks/${task.id}`, "PATCH", { status: "DONE" })} />}
              <button type="button" disabled={!canManageTasks} className="min-w-0 flex-1 text-left disabled:opacity-100" onClick={() => {
                setEditing(task.id); setTitle(task.title); setDescription(task.description ?? "");
                setDueAt(task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 10) : "");
                setPriority(task.priority); setOpen(true);
              }}>
                <span className="break-words font-medium">{task.title}</span>
                <span className="mt-1 block text-[10px]">
                  {task.status === "IN_PROGRESS" ? "En cours · " : ""}
                  {task.priority === "URGENT" ? "Urgent · " : task.priority === "HIGH" ? "Prioritaire · " : ""}
                  {task.dueAt ? `${overdue ? "En retard · " : ""}${new Date(task.dueAt).toLocaleDateString("fr-FR")}` : "Sans échéance"}
                </span>
              </button>
            </div>
          </div>
        );
      })}
      {canEdit && <div className="flex flex-wrap items-center gap-1.5" aria-label="Couleur du deal">
        <button type="button" disabled={busy} title="Aucune couleur" aria-label="Aucune couleur" aria-pressed={!deal.color} className={`h-5 w-5 rounded-full border bg-background text-[10px] ${!deal.color ? "ring-2 ring-offset-1 ring-foreground" : ""}`} onClick={() => save(`/api/deals/${deal.id}`, "PATCH", { color: null })}>×</button>
        {COLORS.map((c) => <button key={c.value} type="button" disabled={busy} title={c.label} aria-label={c.label} aria-pressed={deal.color === c.value} className={`h-5 w-5 rounded-full ${deal.color === c.value ? "ring-2 ring-offset-1 ring-foreground" : ""}`} style={{ backgroundColor: c.hex }} onClick={() => save(`/api/deals/${deal.id}`, "PATCH", { color: c.value })} />)}
      </div>}
      {canManageTasks && <Dialog open={open} onOpenChange={(value) => { setOpen(value); if (!value) reset(); }}>
        <DialogTrigger asChild><Button type="button" variant="outline" size="sm" className="w-full text-xs" onClick={reset}>+ Ajouter une tâche</Button></DialogTrigger>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Modifier la tâche" : "Ajouter une tâche au deal"}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{deal.title}</p>
          <form className="space-y-4" onSubmit={async (e) => {
            e.preventDefault();
            const ok = await save(editing ? `/api/tasks/${editing}` : "/api/tasks", editing ? "PATCH" : "POST", {
              title: title.trim(), description: description.trim() || null, dueAt: dueAt ? `${dueAt}T17:00:00` : null,
              priority, ...(!editing ? { dealId: deal.id, leadId: deal.lead?.id } : {}),
            });
            if (ok) { toast.success(editing ? "Tâche modifiée" : "Tâche ajoutée"); setOpen(false); reset(); }
          }}>
            <div className="flex flex-wrap gap-1.5">{ACTIONS.map((action) => <Button key={action} type="button" variant="outline" size="sm" className="h-auto whitespace-normal text-xs" onClick={() => setTitle(action)}>{action}</Button>)}</div>
            <div className="space-y-1.5"><Label htmlFor={`task-title-${deal.id}`}>Action à effectuer</Label><Input id={`task-title-${deal.id}`} required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor={`task-description-${deal.id}`}>Détails</Label><Input id={`task-description-${deal.id}`} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor={`task-date-${deal.id}`}>Échéance (facultative)</Label><Input id={`task-date-${deal.id}`} type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor={`task-priority-${deal.id}`}>Priorité</Label><select id={`task-priority-${deal.id}`} className="flex h-10 w-full rounded-md border bg-background px-3 text-sm" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}><option value="LOW">Basse</option><option value="MEDIUM">Normale</option><option value="HIGH">Haute</option><option value="URGENT">Urgente</option></select></div>
            {editing && <Button type="button" variant="outline" disabled={busy} onClick={async () => { if (await save(`/api/tasks/${editing}`, "PATCH", { status: "IN_PROGRESS" })) { setOpen(false); reset(); } }}>Marquer en cours</Button>}
            <Button type="submit" disabled={busy || !title.trim()} className="w-full">{busy ? "Enregistrement…" : "Enregistrer la tâche"}</Button>
          </form>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
