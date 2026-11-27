// A table that a phone lays out as blocks (display: block on its parts) loses its table meaning in some browsers (WCAG 1.3.1):
// its parts say what they are, so a screen reader still reads a figure with its column. Call it once the rows are in, and again
// after rows are replaced. A head with scope="row" (or in a body) is a row header; the rest of the heads are column headers.
export function keepTableRoles(table) {
  table.setAttribute('role', 'table');
  for (const g of table.querySelectorAll(':scope > thead, :scope > tbody, :scope > tfoot')) g.setAttribute('role', 'rowgroup');
  for (const r of table.querySelectorAll('tr')) r.setAttribute('role', 'row');
  for (const th of table.querySelectorAll('th')) th.setAttribute('role', th.scope === 'row' ? 'rowheader' : 'columnheader');
  for (const td of table.querySelectorAll('td')) td.setAttribute('role', 'cell');
  return table;
}
