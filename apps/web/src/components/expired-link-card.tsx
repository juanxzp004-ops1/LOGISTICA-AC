export default function ExpiredLinkCard({ companyName }: { companyName: string }) {
  return (
    <main className="page-shell page-shell-plain">
      <div className="plain-card" role="alert">
        <div className="plain-card-icon" aria-hidden="true">⚠️</div>
        <p className="eyebrow">ENLACE DE ACCESO</p>
        <h2>Enlace vencido</h2>
        <p className="muted">Comunícate nuevamente con el propietario de <strong>{companyName}</strong>.</p>
        <p className="plain-card-msg">El enlace de acceso venció o ya se utilizó. Solicita una invitación nueva.</p>
      </div>
    </main>
  );
}
