"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { InterventionForm, emptyIntervention } from "@/components/interventions/intervention-form";

/** Bouton « Nouveau chantier » de la fiche prospect, prérempli depuis le bien et le devis. */
export function CreateInterventionDialog({ leadId, dealId, defaults }: {
  leadId?: string | null; dealId?: string | null;
  defaults: { title: string; services: string[]; surfaceM2: number | null; address: string; postalCode: string; city: string; amountHt: number | null };
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm"><Plus className="h-4 w-4" /> Nouveau chantier</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nouveau chantier</DialogTitle>
          <DialogDescription>À créer quand le devis est signé. L’opportunité passe en « Signé ». Le responsable et les équipiers retrouvent le chantier dans leur espace et reçoivent une invitation d’agenda si Google est connecté.</DialogDescription>
        </DialogHeader>
        <InterventionForm leadId={leadId} dealId={dealId} onDone={() => setOpen(false)}
          initial={{ ...emptyIntervention, ...defaults, amountHt: defaults.amountHt || null }} />
      </DialogContent>
    </Dialog>
  );
}
