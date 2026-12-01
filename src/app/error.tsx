"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <section className="block"><div className="wrap"><div className="panel"><div className="empty">
    <b>This page couldn’t load its data</b>The database may be unreachable. Check DATABASE_URL and try again.
    <div style={{ marginTop: 14 }}><button className="btn" onClick={reset}>Try again</button></div>
  </div></div></div></section>;
}
