# shellcheck shell=sh
set -eu

has_script() {
    node -e 'process.exit(Object.hasOwn(JSON.parse(require("fs").readFileSync("package.json", "utf8")).scripts || {}, process.argv[1]) ? 0 : 1)' "$1"
}

if has_script audit:dependencies; then npm run audit:dependencies; fi
if has_script test; then npm run test; fi
if has_script test:production; then
    if node -e 'const p=JSON.parse(require("fs").readFileSync("package.json", "utf8"));process.exit(p.dependencies?.["@playwright/test"] || p.devDependencies?.["@playwright/test"] ? 0 : 1)'; then
        npx --no-install playwright install --with-deps chromium
    fi
    npm run test:production
fi
