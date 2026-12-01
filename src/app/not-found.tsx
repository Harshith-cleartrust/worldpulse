import Link from "next/link";
export default function NotFound() {
  return <section className="block"><div className="wrap"><div className="panel"><div className="empty"><b>This page doesn’t exist</b><Link className="link" href="/">Go to Overview</Link></div></div></div></section>;
}
