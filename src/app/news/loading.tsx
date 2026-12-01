export default function Loading() {
  return <section className="block"><div className="wrap"><div className="panel">
    {Array.from({ length: 6 }, (_, i) => <div key={i} className="item"><div className="date" /><div>
      <div style={{ height: 16, width: "60%", background: "var(--surf2)", borderRadius: 4, marginBottom: 10 }} />
      <div style={{ height: 12, width: "90%", background: "var(--surf2)", borderRadius: 4 }} /></div></div>)}
  </div></div></section>;
}
