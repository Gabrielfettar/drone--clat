import { redirect } from "next/navigation";

export default function LegacyNewCampaignPage() {
  redirect("/sequences/new");
}
