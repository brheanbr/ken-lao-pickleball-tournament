// Runs before `npm run dev` and `npm run build`. Cloudflare's tools need
// Node 22 or newer; without this check an older Node fails with a cryptic
// "styleText" error from deep inside the Cloudflare plugin.
const REQUIRED_MAJOR = 22;
const major = Number(process.versions.node.split('.')[0]);

if (major < REQUIRED_MAJOR) {
  console.error(`
  This project needs Node ${REQUIRED_MAJOR} or newer (for Cloudflare's tools).
  You're running Node ${process.versions.node}.

  With fnm set up: open a new terminal in this folder and it switches to Node ${REQUIRED_MAJOR}
  automatically (it reads .node-version). Or run: fnm use
`);
  process.exit(1);
}
