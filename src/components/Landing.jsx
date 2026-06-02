const FEATURES = [
  { icon: "ti-search", title: "SEO Audit", desc: "Title, meta, headings, canonicals, robots & sitemap — with paste-ready code fixes." },
  { icon: "ti-map-pin", title: "GEO Signals", desc: "Geographic & local intent: location signals, service-area clarity, local proof." },
  { icon: "ti-robot", title: "AEO / AI Engines", desc: "How quotable you are to ChatGPT, Perplexity & AI Overviews — plus schema gaps." },
  { icon: "ti-shield", title: "Trust & Security", desc: "HTTPS, headers, credibility and E-E-A-T signals that build authority." },
  { icon: "ti-sparkles", title: "Content Studio", desc: "Generative agents that draft citation-ready content in your brand voice." },
  { icon: "ti-file-text", title: "llms.txt Generator", desc: "One click crawls your site and writes a spec-compliant llms.txt for AI engines." },
];

const STEPS = [
  { n: "01", title: "Paste a URL", desc: "Drop in any page or your whole site. No account, no setup." },
  { n: "02", title: "Agents audit it", desc: "SEO, GEO, AEO and Trust run in parallel against the live page." },
  { n: "03", title: "Get fixes & a plan", desc: "Paste-ready code, generated assets, and a prioritized action plan." },
];

export default function Landing({ theme, onToggleTheme, onStart }) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="landing-inner landing-nav-inner">
          <div className="landing-brand">
            <span className="landing-logo">Pulse</span>
            <span className="landing-kicker">AI&nbsp;SEARCH&nbsp;TERMINAL</span>
          </div>
          <div className="landing-nav-actions">
            <button
              className="theme-toggle"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              type="button"
            >
              <i className={`ti ${theme === "dark" ? "ti-sun" : "ti-moon"}`} aria-hidden />
            </button>
            <button className="btn btn-primary" onClick={onStart} type="button">
              Start <i className="ti ti-arrow-right" aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="landing-hero">
          <div className="landing-inner landing-hero-inner">
            <div className="landing-hero-copy">
              <div className="landing-eyebrow">// SEO · GEO · AEO · TRUST</div>
              <h1 className="landing-headline">
                Your AI growth terminal for <span className="grad-text">search visibility</span>.
              </h1>
              <p className="landing-sub">
                Audit any site for SEO, AI-engine citability, geographic signals and trust —
                then generate paste-ready fixes and content. The audit brain behind an AI CMO.
              </p>
              <div className="landing-cta-row">
                <button className="btn btn-primary btn-lg" onClick={onStart} type="button">
                  <i className="ti ti-sparkles" aria-hidden /> Start Free Audit
                </button>
                <a className="btn btn-ghost btn-lg" href="#how">
                  See how it works
                </a>
              </div>
              <div className="landing-trust">No account needed · Your API key stays on the server</div>
            </div>

            <aside className="hero-terminal" aria-hidden="true">
              <div className="hero-terminal-bar">
                <span className="dot dot-r" /><span className="dot dot-y" /><span className="dot dot-g" />
                <span className="hero-terminal-title">pulse — audit</span>
              </div>
              <div className="hero-terminal-body">
                <div className="term-line"><span className="term-prompt">&gt;</span> audit https://acme.com</div>
                <div className="term-line term-dim">crawling · robots.txt · sitemap.xml</div>
                <div className="term-line term-dim">extracting meta · JSON-LD · headings</div>
                <div className="term-line term-ok">✓ SEO 92&nbsp;&nbsp;GEO 78&nbsp;&nbsp;AEO 84&nbsp;&nbsp;Trust 90</div>
                <div className="term-line term-accent">→ 6 paste-ready fixes · llms.txt generated</div>
                <div className="term-line"><span className="term-prompt">&gt;</span> <span className="term-caret" /></div>
              </div>
            </aside>
          </div>
        </section>

        {/* Features */}
        <section className="landing-section">
          <div className="landing-inner">
            <h2 className="landing-h2">One audit. Every surface that ranks you.</h2>
            <div className="feature-grid">
              {FEATURES.map((f, i) => (
                <div className="feature-card" key={f.title} style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="feature-icon"><i className={`ti ${f.icon}`} aria-hidden /></div>
                  <div className="feature-title">{f.title}</div>
                  <div className="feature-desc">{f.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="landing-section landing-how" id="how">
          <div className="landing-inner">
            <h2 className="landing-h2">From URL to action plan in one run.</h2>
            <div className="how-grid">
              {STEPS.map((s) => (
                <div className="how-step" key={s.n}>
                  <div className="how-num grad-text">{s.n}</div>
                  <div className="how-step-title">{s.title}</div>
                  <div className="how-step-desc">{s.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA band */}
        <section className="landing-section">
          <div className="landing-inner">
            <div className="landing-cta-band">
              <div>
                <h2 className="landing-cta-title">Ready to see how AI sees your site?</h2>
                <p className="landing-cta-sub">Run your first audit free — no signup.</p>
              </div>
              <button className="btn btn-primary btn-lg" onClick={onStart} type="button">
                <i className="ti ti-sparkles" aria-hidden /> Start Free Audit
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-inner">
          Pulse · Built with React + Express + Gemini. Your API key stays on the server.
        </div>
      </footer>
    </div>
  );
}
