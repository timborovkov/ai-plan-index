// Render placeholders into the actual content slots so they appear before app.js arrives.
const line = (width = 70) =>
  '<i class="sk-line" style="--w:' + width + '%"></i>';
const block = (kind: string, body: string) =>
  '<div class="sk-' +
  kind +
  '" data-skeleton aria-hidden="true">' +
  body +
  "</div>";
const repeat = (count: number, render: (index: number) => string) =>
  Array.from({ length: count }, (_, i) => render(i)).join("");

function placeholder(kind: string, columns: number) {
  switch (kind) {
    case "table":
      return repeat(
        5,
        (r) =>
          '<tr data-skeleton aria-hidden="true">' +
          repeat(
            columns,
            (c) =>
              "<td>" +
              line([68, 49, 76, 56][(r + c) % 4]) +
              (c === 0 ? line(42) : "") +
              "</td>",
          ) +
          "</tr>",
      );
    case "chips":
      return block(
        kind,
        repeat(3, () => "<i></i>"),
      );
    case "bars":
      return block(
        kind,
        repeat(
          4,
          (i) =>
            "<div><span>" +
            line([62, 53, 70, 58][i]) +
            line(47) +
            "</span><span>" +
            line(48) +
            line(72) +
            "</span>" +
            line([78, 56, 93, 68][i]) +
            "</div>",
        ),
      );
    case "plot":
      return (
        '<div class="score-main sk-score-main" data-skeleton aria-hidden="true">' +
        '<div class="explorer-plot-heading"><h3>' +
        line(85) +
        "</h3><span>" +
        line(80) +
        "</span></div>" +
        '<div class="score-plot-layout"><div class="score-plot"><div class="score-y-title">' +
        line(40) +
        "</div>" +
        '<div class="score-area sk-grid"></div><div class="score-x-title">' +
        line(46) +
        "</div>" +
        '<div class="point-selection sk-highlight-row">' +
        line(75) +
        '</div><div class="score-mobile-legend sk-legend">' +
        repeat(4, () => "<div>" + line(72) + line(52) + "</div>") +
        "</div>" +
        '<div class="sk-caption">' +
        line(62) +
        "</div></div></div></div>" +
        '<div class="score-models sk-score-models" data-skeleton aria-hidden="true">' +
        '<div class="score-models-heading"><h3>' +
        line(75) +
        "</h3>" +
        line(22) +
        "</div>" +
        '<div class="sk-rank-control">' +
        line(20) +
        '<div class="sk-field">' +
        line(62) +
        "</div></div>" +
        '<div class="sk-plan-list">' +
        repeat(
          4,
          () =>
            '<div class="sk-plan"><div class="sk-plan-identity"><i class="sk-avatar"></i><span>' +
            line(76) +
            line(58) +
            "</span>" +
            line(80) +
            '</div><div class="sk-plan-value">' +
            line(25) +
            line(38) +
            "</div></div>",
        ) +
        "</div>" +
        '<div class="sk-model-fields"><div>' +
        line(25) +
        '<div class="sk-field">' +
        line(70) +
        "</div></div><div>" +
        line(40) +
        '<div class="sk-field">' +
        line(55) +
        "</div></div></div>" +
        '<div class="sk-caption">' +
        line(80) +
        line(65) +
        "</div></div>" +
        '<div class="sk-score-readout" data-skeleton aria-hidden="true">' +
        line(22) +
        "<div>" +
        repeat(3, () => "<span>" + line(60) + line(40) + "</span>") +
        "</div></div>"
      );
    case "matrix":
      return block(
        kind,
        repeat(4, () => "<div>" + repeat(4, () => line(62)) + "</div>"),
      );
    case "cards":
      return repeat(4, (i) =>
        block(kind, line(52 + i * 4) + line(84) + line(65)),
      );
    case "pick":
      return block(kind, line(34) + line(62) + line(28) + line(80) + line(71));
    case "total":
      return block(kind, line(55) + line(78));
    case "picker":
      return block(
        kind,
        repeat(5, () => "<div>" + line(48) + line(72) + "</div>"),
      );
    default:
      throw new Error("Unknown loading placeholder " + kind);
  }
}

export function renderPlaceholders(html: string, web: boolean) {
  return html.replace(
    /<!--loading:([a-z]+)(?: (\d+))?-->/g,
    (_, kind, columns) => (web ? placeholder(kind, Number(columns)) : ""),
  );
}
