import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { homeFor } from "@/lib/spaces";

/** Chacun arrive dans son espace : client, pilote, secrétariat ou CRM. */
export default async function Index() {
  const session = await auth();
  if (session?.user) redirect(homeFor(session.user.role));
  redirect("/login");
}
