import Link from "next/link";
import { Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-5 py-20">
      <Logo />
      <h1 className="mt-12 text-3xl tracking-[-0.03em]">We could not find that page</h1>
      <p className="mt-3 text-muted">It may not exist, or this account may not have access to it.</p>
      <Link href="/" className="btn btn-quiet mt-8">Go to the start page</Link>
    </main>
  );
}
