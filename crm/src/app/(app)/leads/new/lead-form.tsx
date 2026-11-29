"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, Building2, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ACQUISITION_SOURCES,
  ACQUISITION_SOURCE_META,
  FRENCH_REGIONS,
  LEAD_STATUSES,
  LEAD_STATUS_META,
  MEDICAL_SPECIALTIES,
} from "@/lib/constants";

type Contact = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  specialty: string;
  title: string;
};

export function LeadForm() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [type, setType] = React.useState<"PERSON" | "COMPANY">("PERSON");

  // Person mode form
  const [personForm, setPersonForm] = React.useState({
    firstName: "",
    lastName: "",
    title: "M.",
    email: "",
    phone: "",
    rppsNumber: "",
    specialty: "",
    hospital: "",
    city: "",
    region: "",
    linkedinUrl: "",
    website: "",
    status: "NEW",
    source: "MANUAL",
    score: "50",
    notes: "",
    companyId: "",
    newCompanyName: "",
  });

  // Company mode form
  const [companyForm, setCompanyForm] = React.useState({
    name: "",
    sector: "",
    website: "",
    city: "",
    region: "",
    description: "",
    acquisitionPotential: "50",
  });

  // Contacts to create with the company
  const [contacts, setContacts] = React.useState<Contact[]>([]);

  const updatePerson = (k: keyof typeof personForm, v: string) => 
    setPersonForm((f) => ({ ...f, [k]: v }));
  
  const updateCompany = (k: keyof typeof companyForm, v: string) => 
    setCompanyForm((f) => ({ ...f, [k]: v }));

  function addContact() {
    setContacts((c) => [...c, { 
      id: Math.random().toString(36).slice(2), 
      firstName: "", 
      lastName: "", 
      email: "", 
      phone: "", 
      specialty: "",
      title: "M."
    }]);
  }

  function removeContact(id: string) {
    setContacts((c) => c.filter((x) => x.id !== id));
  }

  function updateContact(id: string, k: keyof Contact, v: string) {
    setContacts((c) => c.map((x) => x.id === id ? { ...x, [k]: v } : x));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    
    try {
      if (type === "PERSON") {
        // Validate person
        if (!personForm.firstName.trim() || !personForm.lastName.trim()) {
          toast.error("Prénom et nom requis");
          setLoading(false);
          return;
        }
        
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            type: "PERSON",
            ...personForm, 
            score: Number(personForm.score) || 0 
          }),
        });
        if (!res.ok) throw new Error();
        const json = await res.json();
        toast.success("Lead créé");
        router.push(`/leads/${json.id}`);
      } else {
        // Validate company
        if (!companyForm.name.trim()) {
          toast.error("Nom de l'entreprise requis");
          setLoading(false);
          return;
        }
        
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            type: "COMPANY",
            company: companyForm,
            contacts: contacts.filter(c => c.firstName.trim() || c.lastName.trim()),
          }),
        });
        if (!res.ok) throw new Error();
        const json = await res.json();
        toast.success(`Entreprise créée avec ${json.contactsCreated || 0} contacts`);
        router.push(`/companies/${json.companyId}`);
      }
      router.refresh();
    } catch {
      toast.error("Erreur lors de la création");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {/* Type Toggle */}
      <div className="flex rounded-lg border border-black/10 bg-black/[0.02] p-1">
        <button
          type="button"
          onClick={() => setType("PERSON")}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-md text-sm font-medium transition-all ${
            type === "PERSON" 
              ? "bg-gold-500/15 text-gold-600 border border-gold-500/30" 
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <User className="h-4 w-4" /> Personne
        </button>
        <button
          type="button"
          onClick={() => setType("COMPANY")}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-4 rounded-md text-sm font-medium transition-all ${
            type === "COMPANY" 
              ? "bg-gold-500/15 text-gold-600 border border-gold-500/30" 
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Building2 className="h-4 w-4" /> Entreprise
        </button>
      </div>

      {type === "PERSON" ? (
        <>
          <Section title="Identité">
            <Grid>
              <FormField label="Civilité">
                <Select value={personForm.title} onValueChange={(v) => updatePerson("title", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["M.", "Mme"].map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Prénom" required>
                <Input value={personForm.firstName} onChange={(e) => updatePerson("firstName", e.target.value)} />
              </FormField>
              <FormField label="Nom" required>
                <Input value={personForm.lastName} onChange={(e) => updatePerson("lastName", e.target.value)} />
              </FormField>
              <FormField label="N° SIREN / SIRET">
                <Input value={personForm.rppsNumber} onChange={(e) => updatePerson("rppsNumber", e.target.value)} placeholder="9 ou 14 chiffres" />
              </FormField>
            </Grid>
          </Section>

          <Section title="Contact">
            <Grid>
              <FormField label="Email">
                <Input type="email" value={personForm.email} onChange={(e) => updatePerson("email", e.target.value)} />
              </FormField>
              <FormField label="Téléphone">
                <Input value={personForm.phone} onChange={(e) => updatePerson("phone", e.target.value)} placeholder="+33…" />
              </FormField>
              <FormField label="LinkedIn URL">
                <Input value={personForm.linkedinUrl} onChange={(e) => updatePerson("linkedinUrl", e.target.value)} />
              </FormField>
              <FormField label="Site web">
                <Input value={personForm.website} onChange={(e) => updatePerson("website", e.target.value)} />
              </FormField>
            </Grid>
          </Section>

          <Section title="Activité">
            <Grid>
              <FormField label="Secteur d’activité">
                <Select value={personForm.specialty} onValueChange={(v) => updatePerson("specialty", v)}>
                  <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                  <SelectContent>
                    {MEDICAL_SPECIALTIES.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Entreprise">
                <Input value={personForm.hospital} onChange={(e) => updatePerson("hospital", e.target.value)} placeholder="Raison sociale de l’entreprise" />
              </FormField>
              <FormField label="Ville">
                <Input value={personForm.city} onChange={(e) => updatePerson("city", e.target.value)} />
              </FormField>
              <FormField label="Région">
                <Select value={personForm.region} onValueChange={(v) => updatePerson("region", v)}>
                  <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                  <SelectContent>
                    {FRENCH_REGIONS.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </Grid>
          </Section>

          <Section title="Pipeline">
            <Grid>
              <FormField label="Statut">
                <Select value={personForm.status} onValueChange={(v) => updatePerson("status", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LEAD_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>{LEAD_STATUS_META[s].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Source">
                <Select value={personForm.source} onValueChange={(v) => updatePerson("source", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ACQUISITION_SOURCES.map((s) => (
                      <SelectItem key={s} value={s}>{ACQUISITION_SOURCE_META[s].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Score (0-100)">
                <Input type="number" min={0} max={100} value={personForm.score} onChange={(e) => updatePerson("score", e.target.value)} />
              </FormField>
            </Grid>
          </Section>

          <Section title="Notes">
            <Textarea
              rows={4}
              value={personForm.notes}
              onChange={(e) => updatePerson("notes", e.target.value)}
              placeholder="Contexte initial, source d'introduction, qualifications…"
            />
          </Section>
        </>
      ) : (
        <>
          <Section title="Informations entreprise">
            <Grid>
              <FormField label="Nom de l'entreprise" required>
                <Input value={companyForm.name} onChange={(e) => updateCompany("name", e.target.value)} placeholder="Syndic de l’Oise SAS…" />
              </FormField>
              <FormField label="Secteur">
                <Input value={companyForm.sector} onChange={(e) => updateCompany("sector", e.target.value)} placeholder="Cardiologie, Généraliste…" />
              </FormField>
              <FormField label="Site web">
                <Input value={companyForm.website} onChange={(e) => updateCompany("website", e.target.value)} />
              </FormField>
              <FormField label="Ville">
                <Input value={companyForm.city} onChange={(e) => updateCompany("city", e.target.value)} />
              </FormField>
              <FormField label="Région">
                <Select value={companyForm.region} onValueChange={(v) => updateCompany("region", v)}>
                  <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                  <SelectContent>
                    {FRENCH_REGIONS.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Potentiel d'acquisition (0-100)">
                <Input type="number" min={0} max={100} value={companyForm.acquisitionPotential} onChange={(e) => updateCompany("acquisitionPotential", e.target.value)} />
              </FormField>
            </Grid>
            <div className="mt-3">
              <FormField label="Description">
                <Textarea
                  rows={3}
                  value={companyForm.description}
                  onChange={(e) => updateCompany("description", e.target.value)}
                  placeholder="Description de l'entreprise, taille, activité principale…"
                />
              </FormField>
            </div>
          </Section>

          <Section title="Contacts potentiels">
            <div className="space-y-3">
              {contacts.length === 0 && (
                <p className="text-sm text-muted-foreground">Aucun contact ajouté. Cliquez sur le bouton ci-dessous pour ajouter des personnes à cette entreprise.</p>
              )}
              
              {contacts.map((contact, idx) => (
                <div key={contact.id} className="rounded-lg border border-black/10 bg-black/[0.02] p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-gold-600">Contact #{idx + 1}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => removeContact(contact.id)} className="h-7 px-2 text-destructive hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Civilité">
                      <Select value={contact.title} onValueChange={(v) => updateContact(contact.id, "title", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {["M.", "Mme"].map((t) => (
                            <SelectItem key={t} value={t}>{t}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>
                    <FormField label="Fonction">
                      <Input value={contact.specialty} onChange={(e) => updateContact(contact.id, "specialty", e.target.value)} placeholder="Direction, achats, RH…" />
                    </FormField>
                    <FormField label="Prénom">
                      <Input value={contact.firstName} onChange={(e) => updateContact(contact.id, "firstName", e.target.value)} />
                    </FormField>
                    <FormField label="Nom">
                      <Input value={contact.lastName} onChange={(e) => updateContact(contact.id, "lastName", e.target.value)} />
                    </FormField>
                    <FormField label="Email">
                      <Input type="email" value={contact.email} onChange={(e) => updateContact(contact.id, "email", e.target.value)} />
                    </FormField>
                    <FormField label="Téléphone">
                      <Input value={contact.phone} onChange={(e) => updateContact(contact.id, "phone", e.target.value)} />
                    </FormField>
                  </div>
                </div>
              ))}

              <Button type="button" variant="outline" size="sm" onClick={addContact} className="w-full">
                <Plus className="h-4 w-4 mr-1" /> Ajouter un contact
              </Button>
            </div>
          </Section>
        </>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>Annuler</Button>
        <Button type="submit" disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {type === "PERSON" ? "Créer le lead" : "Créer l'entreprise et les contacts"}
        </Button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}{required && <span className="text-rose-600 ml-0.5">*</span>}</Label>
      {children}
    </div>
  );
}
