export default function Logo({ href = "/capture" }: { href?: string }) {
  return (
    <a className="logo" href={href} aria-label="Zeeder Assist">
      <span className="z">Zeeder</span>
      <span className="assist">Assist</span>
    </a>
  );
}
