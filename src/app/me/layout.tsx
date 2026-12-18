import { LogOut } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { Logo } from "@/components/ui";
import { requireCandidate } from "@/lib/auth";

export default async function MyLayout({ children }: { children: React.ReactNode }) {
  const me = await requireCandidate();
  return (
    <div className="min-h-dvh bg-card">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-5 py-3.5 text-sm">
          <Logo href="/me" />
          <span className="ml-auto hidden truncate text-muted sm:inline">{me.email}</span>
          <form action={signOut}><button className="btn btn-quiet btn-sm"><LogOut className="size-3.5" aria-hidden />Sign out</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 pt-10 pb-20">{children}</main>
    </div>
  );
}
