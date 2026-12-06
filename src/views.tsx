import { type ReactNode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { MethodNote } from "../scripts/data-types.ts";

type CloudRow = IndexData["cloud"][number];

function EvidenceLinks({
  links,
}: {
  links: { label: string; url?: string }[];
}) {
  return links
    .filter(({ url }) => url?.startsWith("https://"))
    .map(({ label, url }, index) => (
      <span key={label + url}>
        {index > 0 && " · "}
        <a href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      </span>
    ));
}

function CloudCard({ row }: { row: CloudRow }) {
  const [title, plans, host, workflow, billing, terms, docs, about] = row;
  return (
    <details className="cloud-card">
      <summary>
        <span>
          <b>{title}</b>
          <small>{host}</small>
        </span>
      </summary>
      <div className="cloud-detail">
        <p className="plans">{plans}</p>
        <p>{workflow}</p>
        <p>{billing}</p>
        <p>
          <EvidenceLinks
            links={[
              { label: "Plan terms", url: terms },
              { label: "Workflow docs", url: docs },
              { label: "About", url: about },
            ]}
          />
        </p>
      </div>
    </details>
  );
}

function CloudAgents({ rows }: { rows: CloudRow[] }) {
  if (!rows.length) return <p className="empty">No matching cloud agents.</p>;
  return rows.map((row) => <CloudCard key={row[0]} row={row} />);
}

function Methods({
  notes,
  sources,
}: {
  notes: MethodNote[];
  sources: Record<string, string>;
}) {
  return notes.map(({ title, text, links }) => (
    <div key={title}>
      <h3>{title}</h3>
      <p>{text}</p>
      <p>
        <EvidenceLinks
          links={links.map(({ label, source, url }) => ({
            label,
            url: url ?? (source ? sources[source] : undefined),
          }))}
        />
      </p>
    </div>
  ));
}

function View({
  children,
  onCommit,
}: {
  children: ReactNode;
  onCommit: () => void;
}) {
  useEffect(onCommit, [onCommit]);
  return children;
}

function createView(id: string) {
  let root: Root | undefined;
  let signalReady = () => {};
  const ready = new Promise<void>((resolve) => {
    signalReady = resolve;
  });
  function render(content: ReactNode) {
    const container = document.getElementById(id);
    if (!container) throw new Error("Missing React view #" + id);
    root ??= createRoot(container);
    root.render(<View onCommit={signalReady}>{content}</View>);
  }
  return { render, ready };
}

const renderCloudAgents = createView("cloudGrid");
const renderMethods = createView("methods");

declare global {
  interface Window {
    planIndexViews: {
      ready: Record<"cloud" | "sources", Promise<void>>;
      renderCloudAgents(rows: CloudRow[]): void;
      renderMethods(notes: MethodNote[], sources: Record<string, string>): void;
    };
  }
}

window.planIndexViews = {
  ready: { cloud: renderCloudAgents.ready, sources: renderMethods.ready },
  renderCloudAgents: (rows) =>
    renderCloudAgents.render(<CloudAgents rows={rows} />),
  renderMethods: (notes, sources) =>
    renderMethods.render(<Methods notes={notes} sources={sources} />),
};
