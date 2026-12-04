export function summarize(rows) {
  const pairs = new Map();
  for (const row of rows) {
    const id = row.pair || row.id;
    if (!pairs.has(id)) pairs.set(id, []);
    pairs.get(id).push(row);
  }
  const terminal = [...pairs.values()].filter(group =>
    group.every(row => row.state === "done" || row.state === "failed"));
  const timed = terminal.filter(group => group.every(row => Number.isFinite(row.seconds) && row.state === "done"));
  function side(name) {
    const select = groups => groups.flat().filter(row => (row.side || "A") === name);
    const labeled = select(terminal).filter(row => row.truth);
    const classes = new Set(labeled.map(row => row.truth));
    const scores = [...classes].map(label => {
      const actual = labeled.filter(row => row.truth === label).length;
      const predicted = labeled.filter(row => row.predicted === label);
      const hits = predicted.filter(row => row.truth === label).length;
      return 2 * hits / (actual + predicted.length);
    });
    const times = select(timed).map(row => row.seconds).sort((a,b) => a-b);
    const middle = Math.floor(times.length / 2);
    return {
      median: times.length ? (times[middle] + times[Math.floor((times.length-1)/2)]) / 2 : null,
      timed: times.length, labeled: labeled.length,
      f1: scores.length ? scores.reduce((sum,n) => sum+n,0) / scores.length : null,
      coverage: labeled.length ? labeled.filter(row => row.predicted).length / labeled.length : null,
      failures: select(terminal).filter(row => row.state === "failed").length
    };
  }
  return {a:side("A"), b:side("B"), ab:side("AB"), photos:pairs.size, finished:terminal.length};
}
