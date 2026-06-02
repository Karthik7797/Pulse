export const TABS = [
  { key: "overview", label: "Overview", icon: "ti-chart-bar" },
  { key: "code", label: "Code Fixes", icon: "ti-code" },
  { key: "content", label: "Content", icon: "ti-article" },
  { key: "aeo", label: "AEO", icon: "ti-robot" },
  { key: "geo", label: "GEO", icon: "ti-map-pin" },
  { key: "studio", label: "Studio", icon: "ti-sparkles" },
  { key: "security", label: "Trust & Security", icon: "ti-shield" },
  { key: "external", label: "External Factors", icon: "ti-world" },
  { key: "plan", label: "Action Plan", icon: "ti-list-check" },
];

export const SEVERITY_ORDER = ["critical", "high", "medium", "low"];

export const P_COLOR = {
  critical: { bg: "#FEE2E2", fg: "#991B1B" },
  high: { bg: "#FEF3C7", fg: "#92400E" },
  medium: { bg: "#DBEAFE", fg: "#1E40AF" },
  low: { bg: "#F1F5F9", fg: "#475569" },
};

export const TYPE_COLOR = {
  SEO: { bg: "#EEF2FF", fg: "#4338CA" },
  GEO: { bg: "#ECFDF5", fg: "#065F46" },
  AEO: { bg: "#FFF7ED", fg: "#9A3412" },
  Trust: { bg: "#FDF2F8", fg: "#86198F" },
};

export const STATUS_LABEL = {
  good: { color: "#16A34A", icon: "ti-check" },
  partial: { color: "#D97706", icon: "ti-minus" },
  missing: { color: "#DC2626", icon: "ti-x" },
};

export const DIMENSION_LABEL = {
  seo: "Search Engine Optimization",
  geo: "Geographic / Local SEO",
  aeo: "Answer Engine Optimization",
  trust: "Trust & Authority",
};
