import { TABS } from "../constants";

export default function TabBar({ active, onChange, orientation = "horizontal" }) {
  const vertical = orientation === "vertical";
  return (
    <div
      className={`tabs ${vertical ? "tabs-vertical" : ""}`}
      role="tablist"
      aria-orientation={vertical ? "vertical" : "horizontal"}
    >
      {TABS.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={active === t.key}
          className={`tab ${active === t.key ? "tab-active" : ""}`}
          onClick={() => onChange(t.key)}
          type="button"
        >
          <i className={`ti ${t.icon}`} aria-hidden />
          {t.label}
        </button>
      ))}
    </div>
  );
}
