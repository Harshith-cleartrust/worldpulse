import Link from "next/link";
import { Nav } from "./Nav";

export function Header() {
  return (
    <header className="top">
      <div className="wrap">
        <Link className="logo" href="/" aria-label="World Pulse home"><span className="pulse"><i /><i /></span>WORLD PULSE</Link>
        <Nav />
        <form className="hsearch" action="/news" method="get" role="search">
          <input name="q" placeholder="Search news…" aria-label="Search news" />
        </form>
      </div>
    </header>
  );
}
