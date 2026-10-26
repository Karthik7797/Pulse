import { useEffect, useState } from "react";

export default function SeoWorkPanel({ url }) {
  const [proposal, setProposal] = useState(null);
  const [accessKey, setAccessKey] = useState("");
  const [pullRequest, setPullRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [capability, setCapability] = useState(null);
  const [verification, setVerification] = useState(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/seo/capability?url=${encodeURIComponent(url)}`)
      .then((response) => response.json())
      .then((data) => { if (active) setCapability(data); })
      .catch(() => { if (active) setCapability({ available: false }); });
    return () => { active = false; };
  }, [url]);

  async function request(endpoint, body, headers = {}) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  async function prepare() {
    setBusy(true);
    setError("");
    setProposal(null);
    setPullRequest(null);
    try {
      const data = await request("/api/seo/plan", { url });
      setProposal(data.proposal);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function createPullRequest() {
    setBusy(true);
    setError("");
    try {
      const data = await request("/api/seo/pull-request", { proposal }, { "x-seo-workflow-key": accessKey });
      setPullRequest(data.pullRequest);
      setAccessKey("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError("");
    try {
      const data = await request("/api/seo/verify", { proposal });
      setVerification(data.result);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" style={{ marginBottom: 16, padding: 20 }} aria-label="SEO work">
      <h2 style={{ marginTop: 0 }}>Start SEO work</h2>
      {!capability && <p>Checking the site connection…</p>}
      {capability && !capability.available && <p>This site needs a GitHub connection before Pulse can edit it. GitHub is the first supported platform.</p>}
      {capability?.available && <p>Prepare a homepage title and description change for {capability.repo}. Review it before opening a draft pull request.</p>}
      {capability?.available && !proposal && <button type="button" className="btn btn-primary" disabled={busy} onClick={prepare}>{busy ? "Preparing…" : "Prepare SEO change"}</button>}
      {proposal && !pullRequest && (
        <div className="stack-sm">
          <p><strong>Repository:</strong> {proposal.repo} · {proposal.file}</p>
          <p><strong>Current title:</strong> {proposal.currentTitle || "Missing"}</p>
          <label htmlFor="seo-title">Proposed title</label>
          <input id="seo-title" value={proposal.title} maxLength={90} onChange={(e) => setProposal((p) => ({ ...p, title: e.target.value }))} />
          <label htmlFor="seo-description">Proposed description</label>
          <textarea id="seo-description" value={proposal.description} maxLength={200} rows={3} onChange={(e) => setProposal((p) => ({ ...p, description: e.target.value }))} />
          <p><strong>Reason:</strong> {proposal.reason}</p>
          {!capability?.canCreatePr && <p>The proposal is ready. A server-side GitHub connection must be configured before Pulse can open the pull request.</p>}
          {capability?.canCreatePr && <>
            <label htmlFor="seo-workflow-key">Workflow access key</label>
            <input id="seo-workflow-key" type="password" autoComplete="off" value={accessKey} onChange={(e) => setAccessKey(e.target.value)} />
            <div><button type="button" className="btn btn-primary" disabled={busy || !accessKey} onClick={createPullRequest}>{busy ? "Creating…" : "Open draft pull request"}</button></div>
          </>}
        </div>
      )}
      {pullRequest && <div>
        <p role="status">Draft pull request created: <a href={pullRequest.url} target="_blank" rel="noreferrer">Review PR #{pullRequest.number}</a>.</p>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={verify}>{busy ? "Checking…" : "Verify live site after deployment"}</button>
        {verification && <p role="status">{verification.verified ? "Verified: the live title and description match the proposal." : "The live site does not match yet. Merge and deploy the PR, then check again."}</p>}
      </div>}
      {error && <p role="alert" className="error-row">{error}</p>}
    </section>
  );
}
