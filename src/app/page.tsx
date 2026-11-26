import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { Terminal } from "@/components/Terminal";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!(await isAuthenticated())) redirect("/login");
  return <Terminal />;
}
