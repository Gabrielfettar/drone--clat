import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LoginForm } from "./login-form";
import { Logo } from "@/components/brand/logo";
import { Sparkles, ShieldCheck, Activity } from "lucide-react";

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return (
    <div className="relative min-h-screen w-full overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(0,145,235,0.12),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(10,31,55,0.10),transparent_55%)]" />
      <div className="absolute inset-0 bg-grid [background-size:40px_40px] opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />

      <div className="relative grid min-h-screen md:grid-cols-2">
        {/* Left: branding */}
        <div className="hidden md:flex flex-col justify-between p-10 border-r border-black/5 bg-card/60 backdrop-blur-xl">
          <Logo size={36} />

          <div className="space-y-6">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-gold-500/80">
                Acquisition & pilotage commercial
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight">
                Vos opportunités.
                <br />
                <span className="gold-text">Un temps d’avance.</span>
              </h1>
              <p className="mt-3 max-w-md text-sm text-muted-foreground">
                Le CRM Drone Éclat centralise les demandes de devis, les prospects, les chantiers
                et le pipeline commercial dans un espace simple et performant.
              </p>
            </div>

            <div className="grid gap-3 max-w-md">
              {[
                { icon: Sparkles, title: "Segmentation B2B", body: "Structurez et filtrez toute votre base d’entreprises en quelques secondes." },
                { icon: Activity, title: "Real-time acquisition", body: "Live calls, replies, deals and meetings — one source of truth." },
                { icon: ShieldCheck, title: "Enterprise security", body: "Role-based access, audit logs and encrypted credentials." },
              ].map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.title} className="flex items-start gap-3 rounded-xl border border-black/5 bg-black/[0.02] p-3">
                    <div className="mt-0.5 rounded-lg bg-gold-500/10 p-2 ring-1 ring-gold-500/20">
                      <Icon className="h-4 w-4 text-gold-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{f.title}</p>
                      <p className="text-xs text-muted-foreground">{f.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Drone Éclat — CRM commercial.
          </p>
        </div>

        {/* Right: form */}
        <div className="flex flex-col justify-center px-6 sm:px-12 py-12">
          <div className="mx-auto w-full max-w-sm">
            <div className="md:hidden mb-8">
              <Logo />
            </div>
            <div className="mb-8">
              <h2 className="font-display text-2xl font-semibold tracking-tight">Connexion au CRM Drone Éclat</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Enter your credentials to access the acquisition desk.
              </p>
            </div>

            <LoginForm />

            <div className="mt-8 rounded-lg border border-black/5 bg-black/[0.02] p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Accès réservé à l’équipe Drone Éclat</p>
              <p className="mt-1">Utilisez votre adresse professionnelle et votre mot de passe personnel.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
