import { redirect } from "next/navigation";

export default function LegacySidebarPage() {
  redirect("/");
  return null;
}
