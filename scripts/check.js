const report = Object.values(require("../coverage.json"));
if (!report.length) throw Error("Empty coverage report");
for (const file of report) {
  for (const [name, counts] of Object.entries({
    statements: Object.values(file.s),
    branches: Object.values(file.b).flat(),
    functions: Object.values(file.f),
    lines: Object.values(file.l || {})
  })) {
    if (!counts.length && name === "lines") {
      const byLine = {};
      for (const [id, info] of Object.entries(file.statementMap)) {
        const line = info.start.line;
        byLine[line] = Math.max(byLine[line] || 0, file.s[id]);
      }
      counts.push(...Object.values(byLine));
    }
    const percent = 100 * counts.filter(n => n > 0).length / counts.length;
    console.log(file.path, name, percent.toFixed(2) + "%");
    if (!(percent >= 75)) process.exitCode = 1;
  }
}
