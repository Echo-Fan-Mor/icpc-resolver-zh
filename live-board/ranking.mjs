// Rows are already ordered by the source. Each count produces competition ranks (1, 2, 2, 4).
export function assignDisplayRanks(rows, isTie) {
  let previous = null;
  let previousOfficial = null;
  let officialCount = 0;

  rows.forEach((row, index) => {
    row.combinedRank = previous && isTie(previous, row) ? previous.combinedRank : index + 1;
    previous = row;
    row.rank = null;
    if (!row.unofficial) {
      officialCount++;
      row.rank = previousOfficial && isTie(previousOfficial, row) ? previousOfficial.rank : officialCount;
      previousOfficial = row;
    }
  });
}
