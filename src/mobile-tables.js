const compactDataTable = window.matchMedia('(max-width: 760px)');
const tablePageSize = () => compactDataTable.matches ? 6 : 10;
compactDataTable.addEventListener('change', () => {
  for (const state of mobileTableStates.values()) {
    state.pageSize = tablePageSize();
    updateDataTablePage(state);
  }
});
const mobileTableStates = new Map();
const mobileTableSortSelector = 'button[data-sort], button[data-model-sort], button[data-bench-sort], button[data-table-sort]';
const plainGuideTables = {
  creditBody: { columns: [0, 1, 2, 3], numeric: [1, 2], initial: [0, 1], search: 'Search credit terms' },
  repositoryBody: { columns: [0, 1, 2, 3, 4], numeric: [3, 4], initial: [3, -1], search: 'Search models, efforts or agents' },
  benchBody: { columns: [0, 1, 2], numeric: [2], initial: [2, -1], search: 'Search models or harnesses' },
  planBody: { columns: [0, 1, 2], numeric: [1], initial: [0, 1] },
};

function setupMobileTables() {
  for (const body of document.querySelectorAll('tbody[id]')) {
    if (body.id === 'mixBody' || body.id === 'budgetExplorerRows' || mobileTableStates.has(body.id)) continue;
    const table = body.closest('table');
    const head = table?.tHead;
    const headerRow = head?.rows[0];
    if (!headerRow) continue;

    const wrapper = table.closest('.tablebox');
    wrapper?.classList.add('mobile-data-wrap');
    const placement = wrapper || table;
    const tableLabel = wrapper?.getAttribute('aria-label');
    if (tableLabel && !table.caption && !table.hasAttribute('aria-labelledby') && !table.hasAttribute('aria-label')) {
      table.setAttribute('aria-label', tableLabel);
    }

    table.classList.add('data-table');
    table.setAttribute('role', 'table');
    head.setAttribute('role', 'rowgroup');
    headerRow.setAttribute('role', 'row');
    body.setAttribute('role', 'rowgroup');

    const columns = Array.from(headerRow.cells, (header, index) => {
      header.setAttribute('role', 'columnheader');
      if (!header.id) header.id = `${body.id}-column-${index + 1}`;
      return { header, label: header.textContent.replace(/↕/g, '').trim() };
    });

    const state = { body, columns, rows: [], page: 0, pageSize: tablePageSize() };
    mobileTableStates.set(body.id, state);
    setupDataTablePager(state, placement, tableLabel);
    if (plainGuideTables[body.id]) setupPlainGuideTable(state, placement, plainGuideTables[body.id]);

    const sorts = columns.flatMap(({ header, label }) => {
      const button = header.querySelector(mobileTableSortSelector);
      return button ? [{ header, label, button }] : [];
    });
    if (sorts.length) {
      for (const { button, label } of sorts) {
        button.innerHTML = esc(label)+' <svg class="sort-icon" viewBox="0 0 12 12" aria-hidden="true"><path class="sort-up" d="m3 5 3-3 3 3"/><path class="sort-down" d="m3 7 3 3 3-3"/></svg>';
        button.setAttribute('aria-label', 'Sort by '+label);
      }
      setupMobileTableSort(state, sorts, placement, tableLabel);
    }
    refreshMobileTable(body.id);
  }
  setupGuidePlanToggles();
}

function setupPlainGuideTable(state, placement, config) {
  const plain = { sort: config.initial, config, records: [] };
  state.plain = plain;
  for (const index of config.columns) {
    if (!state.columns[index]) continue;
    const { header, label } = state.columns[index];
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tableSort = String(index);
    button.textContent = `${label} ↕`;
    button.setAttribute('aria-label', `Sort by ${label}`);
    header.replaceChildren(button);
    button.addEventListener('click', () => {
      const [current, direction] = plain.sort;
      plain.sort = [index, index === current ? -direction : index === config.initial[0] ? config.initial[1] : 1];
      updatePlainGuideTable(state);
    });
  }
  if (config.search) {
    const filters = document.createElement('div');
    filters.className = 'filters';
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'control search';
    search.placeholder = config.search;
    search.setAttribute('aria-label', config.search);
    search.setAttribute('aria-controls', state.body.id);
    search.addEventListener('input', () => updatePlainGuideTable(state));
    filters.append(search);
    placement.before(filters);
    plain.search = search;
  }
}

function sortableGuideCell(row, index, numeric) {
  const cell = row.cells[index];
  if (!cell) return null;
  const value = cell.dataset.sortValue ?? cell.textContent.trim();
  if (!numeric) return value;
  if (value === 'Free') return 0;
  const number = value.replaceAll(',', '').match(/-?\d+(?:\.\d+)?/);
  return number ? Number(number[0]) : null;
}

function updatePlainGuideTable(state) {
  const { body, columns, plain } = state;
  const [index, direction] = plain.sort;
  const numeric = plain.config.numeric.includes(index);
  const pinned = plain.records.filter(row => row.classList.contains('is-compared'));
  const browse = sortRows(plain.records.filter(row => !row.classList.contains('is-compared')), [index, direction], sortable => sortableGuideCell(sortable, index, numeric));
  const ordered = [...pinned, ...browse];
  const terms = (plain.search?.value || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  state.rows = ordered.filter(row => {
    const matches = !terms.length || row.classList.contains('is-compared') || terms.every(term => row.textContent.toLowerCase().includes(term));
    row.classList.toggle('data-page-hidden', !matches);
    return matches;
  });
  if (ordered.length) body.append(...ordered);
  plain.empty?.remove();
  if (!state.rows.length && terms.length) {
    const row = body.insertRow();
    row.setAttribute('role', 'row');
    const cell = row.insertCell();
    cell.setAttribute('role', 'cell');
    cell.colSpan = columns.length;
    cell.className = 'empty';
    cell.textContent = 'No matching rows.';
    plain.empty = row;
  }
  for (const { header } of columns) header.removeAttribute('aria-sort');
  columns[index]?.header.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
  state.page = 0;
  updateDataTablePage(state);
  syncGuideSortSelect(state);
}

function setupDataTablePager(state, placement, tableLabel) {
  const pager = document.createElement('nav');
  pager.className = 'data-pager';
  pager.hidden = true;
  pager.setAttribute('aria-label', `${tableLabel || 'Data table'} pagination`);

  const status = document.createElement('span');
  status.className = 'data-pager-status';
  status.setAttribute('role', 'status');

  const actions = document.createElement('div');
  actions.className = 'data-pager-actions';
  const makeButton = (label, delta) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button';
    button.textContent = label;
    button.setAttribute('aria-controls', state.body.id);
    button.addEventListener('click', () => {
      state.page += delta;
      updateDataTablePage(state);
      const firstRow = state.pageFirstRow;
      if (firstRow) {
        firstRow.tabIndex = -1;
        firstRow.focus({ preventScroll: true });
        firstRow.scrollIntoView({ block: 'start' });
      }
    });
    return button;
  };
  const previous = makeButton('Previous', -1);
  const next = makeButton('Next', 1);
  actions.append(previous, next);
  pager.append(status, actions);
  placement.after(pager);
  state.pager = { pager, status, previous, next };
}

function setupMobileTableSort(state, sorts, placement, tableLabel) {
  const select = document.createElement('select');
  select.className = 'mobile-table-sort control';
  select.setAttribute('aria-label', tableLabel ? `Sort ${tableLabel.toLowerCase()}` : 'Sort rows');
  select.setAttribute('aria-controls', state.body.id);
  const placeholder = new Option('Sort by…', '');
  placeholder.disabled = true;
  select.add(placeholder);

  sorts.forEach(({ label }, index) => {
    select.add(new Option(`${label} · Ascending`, `${index}:ascending`));
    select.add(new Option(`${label} · Descending`, `${index}:descending`));
  });
  const filters = placement.previousElementSibling;
  if (filters?.classList.contains('filters')) filters.append(select);
  else placement.before(select);
  state.sort = { select, sorts };

  select.addEventListener('change', () => {
    const [index, direction] = select.value.split(':');
    const sort = sorts[index];
    if (!sort || sort.header.getAttribute('aria-sort') === direction) return;
    sort.button.click();
    // Each header chooses its own starting direction when first selected.
    if (sort.header.getAttribute('aria-sort') !== direction) sort.button.click();
  });
}

function refreshMobileTable(bodyId) {
  const state = mobileTableStates.get(bodyId);
  if (!state) return;

  const rows = Array.from(state.body.rows);
  state.rows = rows.filter(row => !row.cells[0]?.classList.contains('empty'));
  state.page = 0;
  for (const row of rows) {
    row.setAttribute('role', 'row');
    for (const cell of row.cells) {
      cell.setAttribute('role', 'cell');
      const column = state.columns[cell.cellIndex];
      if (column && cell.colSpan === 1 && !cell.classList.contains('empty')) {
        cell.dataset.label = column.label;
        cell.setAttribute('headers', column.header.id);
      }
    }
  }
  if (state.plain) {
    state.plain.records = state.rows;
    updatePlainGuideTable(state);
  } else {
    updateDataTablePage(state);
    syncGuideSortSelect(state);
  }
}

function syncGuideSortSelect(state) {
  if (state.sort) {
    const { select, sorts } = state.sort;
    const index = sorts.findIndex(({ header }) => header.hasAttribute('aria-sort'));
    select.value = index < 0 ? '' : `${index}:${sorts[index].header.getAttribute('aria-sort')}`;
  }
}

function updateDataTablePage(state) {
  const { rows, pager: { pager, status, previous, next } } = state;
  const pinned = rows.filter(row => row.classList.contains('is-compared'));
  const browse = rows.filter(row => !row.classList.contains('is-compared'));
  const browsePageSize = Math.max(2, state.pageSize - pinned.length);
  const pageCount = Math.max(1, Math.ceil(browse.length / browsePageSize));
  state.page = Math.min(pageCount - 1, Math.max(0, state.page));
  const start = state.page * browsePageSize;
  const end = Math.min(start + browsePageSize, browse.length);
  pinned.forEach(row => row.classList.remove('data-page-hidden'));
  browse.forEach((row, index) => row.classList.toggle('data-page-hidden', index < start || index >= end));
  state.pageFirstRow = browse[start] || pinned[0];
  const range = browse.length ? (start + 1) + '–' + end + ' of ' + browse.length : '';
  const extra = pinned.length ? pinned.length + ' selected' : '';
  status.textContent = [range ? range + (pinned.length ? ' more' : '') : '', extra].filter(Boolean).join(' · ');
  previous.disabled = state.page === 0;
  next.disabled = state.page >= pageCount - 1;
  pager.hidden = pageCount <= 1;
}

function guidePlanToggleMarkup(name, rowId = '') {
  if (!planByName.has(name)) return '';
  const selected = isComparedPlan(name);
  const label = selected ? '<span class="selected-plan-marker">Selected</span>' : 'Compare';
  return '<button type="button" class="catalog-compare plan-selection-toggle" data-guide-plan="'+esc(name)+'" data-guide-row="'+esc(rowId)+'"'
    +' aria-pressed="'+selected+'" aria-label="Compare '+esc(name)+'">'+label+'</button>';
}

function allowancePlanName(name) {
  return name === 'Google AI Ultra' && planByName.has('Google AI Ultra 20×') ? 'Google AI Ultra 20×' : name;
}

function guideAllowanceAlternatives(rows) {
  if (!rows.length) return '';
  return '<details class="inline allowance-alternatives"><summary>Other examples ('+rows.length+')</summary><ul>'
    +rows.map(row => '<li><b>'+esc(row.model)+'</b> · '+formatCapacity(row)+'<div>'+evidence(row)+'</div></li>').join('')
    +'</ul></details>';
}

function renderGuideCapacity() {
  const query = $('capSearch').value;
  const current = $('capCurrent').checked;
  const hosted = $('capCloud').checked;
  const category = $('capType').value;
  const filtered = data.capacity.filter(row => (capacityPlanFilter.length ? capacityPlanFilter.includes(row.plan) : includes(query, row.plan, row.model, row.method))
    && (!category || category === row.category) && (!hosted || row.cloud === 'Hosted') && (!current || !row.historicalSnapshot));
  const ordered = sortRows(filtered, capSort, (row, key) => key === 'ratio' ? ratioOf(row) : row[key]);
  const pinned = comparedPlans.flatMap(name => {
    const plan = planByName.get(name);
    if (!plan) return [];
    const row = ordered.find(candidate => allowancePlanName(candidate.plan) === name);
    return row ? [{ row, name, selected: true }] : [];
  });
  const pinnedNames = new Set(pinned.map(({ name }) => name));
  const examples = new Map(pinned.map(({ row, name }) => [name, ordered.filter(example => example.id !== row.id && allowancePlanName(example.plan) === name)]));
  const browse = ordered.filter(row => !pinnedNames.has(allowancePlanName(row.plan))).map(row => ({ row, name: allowancePlanName(row.plan), selected: false }));
  const rows = [...pinned, ...browse];
  $('capacityBody').innerHTML = rows.map(({ row, name, selected }) => {
    const label = row.model ? '<small>Example · '+esc(row.model)+'</small>' : '';
    const alternatives = selected ? guideAllowanceAlternatives(examples.get(name)) : '';
    return '<tr'+(selected?' class="is-compared"':'')+'><td class="name"><div class="cap-identity"><div><b class="record-primary">'+planNameLink(name,row.planSource)+'</b>'+label+'</div>'+guidePlanToggleMarkup(name,row.id)+'</div></td>'
      +'<td class="num">'+fee(row.price)+(row.metered?' top-up':'')+'</td><td class="num"><b>'+formatCapacity(row)+'</b></td>'
      +'<td class="num">'+shownRange(ratioOf(row),row.low>0?row.price/row.low/share:null,'ratio')+'</td><td>'+esc(hostLabel(row.cloud))+'</td><td class="more">'+evidence(row)+alternatives+'</td></tr>';
  }).join('') || '<tr><td colspan="6" class="empty">No matching allowance rows.</td></tr>';
  $('capacityCount').textContent = filtered.length+' matching of '+data.capacity.length+' allowance examples.'+(pinned.length?' '+pinned.length+' compared plans pinned.':'')
    +' Cost per $1 uses '+Math.round(share*100)+'% of base capacity.';
  updateSortAria('data-sort', capSort);
  refreshMobileTable('capacityBody');
}

function renderGuideCatalog() {
  const query = $('planSearch').value;
  const category = $('planCategory').value;
  const hosted = $('planCloud').checked;
  const priced = $('planValued').checked;
  const filtered = data.catalog.filter(plan => (!category || category===plan.cat) && (!hosted || plan.cloud === 'Hosted')
    && (!priced || planAllowanceRows(plan.name).some(row=>row.high>0&&(!row.historicalSnapshot||row.id==='sol')))
    && includes(query,plan.name,plan.cat,plan.models,plan.usage,plan.extras));
  const pinned = comparedPlans.map(name => planByName.get(name)).filter(Boolean);
  const rows = [...pinned, ...filtered.filter(plan => !isComparedPlan(plan.name))];
  $('planBody').innerHTML = rows.map(plan => {
    const detailLinks = withLinks(link(plan.src,'Provider pricing'),plan.src!==plan.feature&&link(plan.feature,'Feature details'),link(plan.checkout,'Open checkout'));
    const detail = '<details class="inline catalog-detail"><summary>Models and terms</summary><b>'+esc(plan.models)+'</b><p>'+esc(plan.usage)+'</p>'
      +(plan.extras?'<p>'+esc(plan.extras)+'</p>':'')+(plan.auditNote?'<p>'+esc(plan.auditNote)+'</p>':'')+'<p>'+detailLinks+'</p></details>';
    return '<tr'+(isComparedPlan(plan.name)?' class="is-compared"':'')+'><td class="name" data-sort-value="'+esc(plan.name)+'"><b class="record-primary catalog-plan-name">'+providerMark(plan.name)+planNameLink(plan.name)+'</b><small>'+esc(plan.audience||plan.cat)+'</small></td>'
      +'<td class="num" data-sort-value="'+esc(plan.metered?'':plan.price??'')+'">'+planPrice(plan)+'</td><td class="catalog-cloud">'+esc(hostLabel(plan.cloud))+'</td><td class="catalog-terms">'+detail+'</td>'
      +'<td class="catalog-action">'+guidePlanToggleMarkup(plan.name)+'</td></tr>';
  }).join('') || '<tr><td colspan="5" class="empty">No matching plans.</td></tr>';
  $('planCount').textContent = filtered.length+' matching of '+data.catalog.length+' plans.'+(pinned.length?' '+pinned.length+' compared plans pinned.':'');
  refreshMobileTable('planBody');
}

let guidePlanTogglesReady = false;
function setupGuidePlanToggles() {
  if (guidePlanTogglesReady) return;
  guidePlanTogglesReady = true;
  const previous = window.onGuideSelectionChange;
  window.onGuideSelectionChange = () => {
    previous?.();
    renderCapacity();
    renderPlans();
  };
  for (const [bodyId, searchId] of [['capacityBody','capSearch'], ['planBody','planSearch']]) {
    const body = document.getElementById(bodyId);
    body?.addEventListener('click', event => {
      const control = event.target.closest('[data-guide-plan]');
      if (!control) return;
      const { guidePlan: name, guideRow: rowId } = control.dataset;
      if (!toggleComparedPlan(name)) {
        openComparePicker(name);
        return;
      }
      const options = Array.from(body.querySelectorAll('tr:not(.data-page-hidden) [data-guide-plan]')).filter(button => button.dataset.guidePlan === name);
      const replacement = options.find(button => button.dataset.guideRow === rowId) || options[0] || document.getElementById(searchId);
      replacement?.focus({ preventScroll: event.detail !== 0 });
    });
  }
}
