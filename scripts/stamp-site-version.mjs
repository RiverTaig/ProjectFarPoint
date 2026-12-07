// Run before committing/pushing: npm run version:stamp
// Keep the label in Pacific time, independent of the computer running this script.
import { writeFileSync } from 'node:fs';
const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', year: '2-digit', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date()).map(({ type, value }) => [type, value]));
const version = `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}`;
writeFileSync(new URL('../src/siteVersion.ts', import.meta.url),
  `// Update before committing/pushing with: npm run version:stamp (Pacific time).\nexport const siteVersion = '${version}';\n`);
console.log(`Site version: ${version} (Pacific time). Commit src/siteVersion.ts with your changes.`);
