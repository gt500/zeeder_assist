import Logo from "@/components/Logo";
import { signOut } from "../login/actions";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="topbar">
        <Logo />
        <nav>
          <a href="/capture">Capture</a>
          <a href="/qr">QR</a>
          <form action={signOut}><button type="submit">Sign out</button></form>
        </nav>
      </header>
      {children}
    </>
  );
}
