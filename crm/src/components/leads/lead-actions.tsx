"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Phone,
  PhoneCall,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Calendar,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LEAD_STATUSES, LEAD_STATUS_META, CALL_OUTCOME_META } from "@/lib/constants";
import type { LeadStatus, CallOutcome } from "@prisma/client";

export function LeadStatusSelect({
  leadId,
  current,
  canWrite,
}: {
  leadId: string;
  current: LeadStatus;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [updating, setUpdating] = React.useState(false);

  async function update(status: string) {
    if (status === current) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
      toast.success("Statut mis à jour");
      router.refresh();
    } catch {
      toast.error("Échec de la mise à jour");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <Select value={current} onValueChange={update} disabled={!canWrite || updating}>
      <SelectTrigger className="w-[170px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {LEAD_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            <span className="flex items-center gap-2">
              <span className={`h-1.5 w-1.5 rounded-full ${LEAD_STATUS_META[s].dot}`} />
              {LEAD_STATUS_META[s].label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function LogCallDialog({ leadId, canWrite }: { leadId: string; canWrite: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [outcome, setOutcome] = React.useState<CallOutcome>("CONNECTED");
  const [notes, setNotes] = React.useState("");
  const [duration, setDuration] = React.useState("180");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          outcome,
          duration: Number(duration) || 0,
          notes,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Appel logué");
      setOpen(false);
      setNotes("");
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" disabled={!canWrite}>
          <PhoneCall className="h-4 w-4" /> Logger appel
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvel appel</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Résultat</Label>
              <Select value={outcome} onValueChange={(v) => setOutcome(v as CallOutcome)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CALL_OUTCOME_META).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Durée (sec)</Label>
              <Input type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Résumé de la conversation, prochaines étapes…"
              rows={5}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BookAppointmentDialog({
  leadId,
  leadEmail,
  leadName,
  canWrite,
}: {
  leadId: string;
  leadEmail?: string | null;
  leadName: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [startsAt, setStartsAt] = React.useState("");
  const [durationMin, setDurationMin] = React.useState("30");
  const [email, setEmail] = React.useState(leadEmail ?? "");
  const [title, setTitle] = React.useState(`Visite Drone Éclat — ${leadName}`);
  const [description, setDescription] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!startsAt) return;
    setLoading(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          title,
          description,
          startsAt: new Date(startsAt).toISOString(),
          durationMin: Number(durationMin) || 30,
          attendeeEmail: email || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error();
      if (data.googleMeetLink) {
        toast.success("RDV créé — invitation Google Meet envoyée au client");
      } else {
        toast.success("RDV créé", {
          description: data.warning,
        });
      }
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Erreur lors de la création du rendez-vous");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!canWrite}>
          <Calendar className="h-4 w-4" /> Booker RDV
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Booker un rendez-vous (Google Meet)</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Titre</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Date et heure</Label>
              <Input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Durée</Label>
              <Select value={durationMin} onValueChange={setDurationMin}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 min</SelectItem>
                  <SelectItem value="30">30 min</SelectItem>
                  <SelectItem value="45">45 min</SelectItem>
                  <SelectItem value="60">1 h</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Email du client (invitation Meet)</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="client@exemple.fr"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Description (visible dans l'invitation)</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Ordre du jour, lien visio inclus automatiquement…"
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading || !startsAt}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
              Créer et envoyer l'invitation
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddNoteDialog({ leadId, canWrite }: { leadId: string; canWrite: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [note, setNote] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "NOTE", title: "a ajouté une note", description: note }),
      });
      if (!res.ok) throw new Error();
      toast.success("Note ajoutée");
      setOpen(false);
      setNote("");
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!canWrite}>
          <MessageSquare className="h-4 w-4" /> Note
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajouter une note</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={6} placeholder="Note interne…" />
          <DialogFooter>
            <Button type="submit" disabled={loading || !note.trim()}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateTaskDialog({ leadId, canWrite }: { leadId: string; canWrite: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [dueAt, setDueAt] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          title,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Tâche créée");
      setOpen(false);
      setTitle("");
      setDueAt("");
      router.refresh();
    } catch {
      toast.error("Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!canWrite}>
          <Calendar className="h-4 w-4" /> Tâche
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle tâche</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Titre</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Relancer Dr. Cohen…" />
          </div>
          <div className="space-y-1.5">
            <Label>Échéance</Label>
            <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Créer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
