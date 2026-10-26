import { useEffect, useState } from "react";

export default function GithubConnection({ url, report }) {
  const [status, setStatus] = useState(null);
  const [installations, setInstallations] = useState([]);
  const [installationId, setInstallationId] = useState("");
  const [repositories, setRepositories] = useState([]);
  const [repository, setRepository] = useState("");
  const [pageFile, setPageFile] = useState("src/app/page.tsx");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/github/status").then((r) => r.json()).then(setStatus).catch(() => setError("Could not check GitHub connection."));
  }, []);

  useEffect(() => {
    if (!status?.connected) return;
    fetch("/api/github/installations").then((r) => r.json()).then((data) => {
      if (data.error) throw new Error(data.error);
      setInstallations(data.installations || []);
    }).catch((e) => setError(e.message));
  }, [status?.connected]);

  useEffect(() => {
    if (!installationId) return;
    setRepositories([]);
    setRepository("");
    fetch(`/api/github/installations/${installationId}/repositories`).then((r) => r.json()).then((data) => {
      if (data.error) throw new Error(data.error);
      setRepositories(data.repositories || []);
    }).catch((e) => setError(e.message));
  }, [installationId]);

  async function link() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/github/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, installationId, repository, pageFile }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not link the site.");
      setStatus((current) => ({ ...current, linkedSite: data.linkedSite }));
      window.dispatchEvent(new Event("pulse-github-linked"));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  function connect() {
    try {
      sessionStorage.setItem("pulse-return-url", url);
      if (report) sessionStorage.setItem("pulse-return-report", JSON.stringify(report));
    } catch { /* ignore */ }
    window.location.href = "/api/github/start";
  }

  if (!status) return <div className="card" style={{ padding: 20, marginBottom: 16 }}>Checking source code connection…</div>;

  let sameSite = false;
  try { sameSite = status.linkedSite?.origin === new URL(url).origin; } catch { /* ignore */ }

  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-label="Connect source code">
      <h2 style={{ marginTop: 0 }}>Connect source code</h2>
      {!status.configured && <p>GitHub sign-in needs to be configured by the Pulse operator before users can connect repositories.</p>}
      {status.configured && !status.connected && <button type="button" className="btn btn-primary" onClick={connect}>Sign in with GitHub</button>}
      {status.connected && <>
        <p>Signed in as <strong>{status.user?.login}</strong>.</p>
        {sameSite && <p role="status">Connected: <strong>{status.linkedSite.repository}</strong> ({status.linkedSite.branch}) for {status.linkedSite.origin}</p>}
        {!sameSite && <>
          <p>Select the GitHub App installation and repository that deploys this website.</p>
          <label htmlFor="github-installation">GitHub account</label>
          <select id="github-installation" value={installationId} onChange={(e) => setInstallationId(e.target.value)}>
            <option value="">Choose account</option>
            {installations.map((item) => <option key={item.id} value={item.id}>{item.account}</option>)}
          </select>
          <label htmlFor="github-repository">Repository</label>
          <select id="github-repository" value={repository} onChange={(e) => setRepository(e.target.value)} disabled={!installationId}>
            <option value="">Choose repository</option>
            {repositories.map((item) => <option key={item.fullName} value={item.fullName}>{item.fullName}</option>)}
          </select>
          <label htmlFor="github-page-file">Homepage source file (Next.js App Router)</label>
          <input id="github-page-file" value={pageFile} onChange={(e) => setPageFile(e.target.value)} />
          <div><button type="button" className="btn btn-primary" disabled={!repository || busy} onClick={link}>{busy ? "Connecting…" : "Link this site"}</button></div>
          {installations.length === 0 && <p>No installed repositories found. {status.installUrl ? <a href={status.installUrl} target="_blank" rel="noreferrer">Install the Pulse GitHub App</a> : "Install the Pulse GitHub App"} for the repository you want to edit, then refresh this page.</p>}
        </>}
      </>}
      {error && <p role="alert" className="error-row">{error}</p>}
    </section>
  );
}
