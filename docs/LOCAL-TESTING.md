# Local test setup

Run these commands from the repository root. The test dependencies are pinned
in `package-lock.json`; on a fresh checkout install them with `npm ci`. Note
that `npm ci` replaces the root `node_modules` directory, so don't run it over
local dependencies you need to preserve.

For the browser tests, either install Playwright's pinned Chromium with
`npm run test:browser-install`, or provide an installed Chrome executable via
`CHROME`. On macOS, for example:

```sh
export CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
```

Some branding tests independently select Chrome at that macOS path if it
exists, and otherwise use Playwright's installed Chromium; they do not honor
`CHROME`. Therefore install Playwright Chromium when that path is unavailable.
Using a separately installed Chrome means its version is not pinned by the
project and results may differ from Playwright Chromium.

The login startup tests also need the actual pinned MeshCentral 1.2.1 package.
Without it those cases are skipped, not passed. To fetch and unpack just the
published package into a new temporary directory (without installing its
runtime dependencies or touching a live MeshCentral installation):

```sh
TEST_MESH_DIR="$(mktemp -d)"
npm pack meshcentral@1.2.1 --pack-destination "$TEST_MESH_DIR"
tar -xzf "$TEST_MESH_DIR/meshcentral-1.2.1.tgz" -C "$TEST_MESH_DIR"
export NTCD_TEST_MESHCENTRAL_DIR="$TEST_MESH_DIR/package"
node -p "require(process.env.NTCD_TEST_MESHCENTRAL_DIR + '/package.json').version"
test -f "$NTCD_TEST_MESHCENTRAL_DIR/views/login2.handlebars"
test -f "$NTCD_TEST_MESHCENTRAL_DIR/views/login2-min.handlebars"
npm test
```

Check that the printed version is `1.2.1` and inspect the test summary for
failures and skips. The temporary directory can be removed when no longer
needed.
