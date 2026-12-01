import Logo from "@/components/Logo";
import { signOut } from "../login/actions";
import { currentMembership } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await currentMembership();
  return (
    <>
      <header className="topbar">
        <Logo />
        <nav>
          <a href="/capture">Capture</a>
          {me && me.role !== "agent" && <a href="/qr">QR</a>}
          {me?.role === "admin" && <a href="/users">Users</a>}
          <form action={signOut}><button type="submit">Sign out</button></form>
        </nav>
      </header>
      {children}
    </>
  );
}
