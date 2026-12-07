import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { prepareBoot } from '../../ui-shared/prepare-boot.mjs';
const target = new URL("../dist/public/", import.meta.url);
mkdirSync(target, { recursive: true });
cpSync(new URL("../public/", import.meta.url), target, { recursive: true });
prepareBoot(target, [['index.html', 'console'], ['setup.html', 'setup']]);
cpSync(new URL("../../../apps/ui-shared/assets/piwork-logo.png", import.meta.url), new URL("piwork-logo.png", target));
const tokens = readFileSync(new URL("../../ui-shared/tokens.css", import.meta.url), "utf8");
const controls = readFileSync(new URL("../../ui-shared/controls.css", import.meta.url), "utf8");
const formControls = readFileSync(new URL("../../ui-shared/form-controls.css", import.meta.url), "utf8");
const styles = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
writeFileSync(new URL("style.css", target), tokens + "\n" + formControls + "\n" + controls + "\n" + styles);

cpSync(new URL("../../../apps/ui-shared/browser-crypto.js", import.meta.url), new URL("../dist/browser/browser-crypto.js", import.meta.url));
// Shared language runtime and this app's plain-JS catalog stay flat-native
// modules next to the compiled browser entry points.
cpSync(new URL("../../../apps/ui-shared/i18n.js", import.meta.url), new URL("../dist/browser/i18n.js", import.meta.url));
cpSync(new URL("../../../apps/ui-shared/boot.js", import.meta.url), new URL("../dist/browser/boot.js", import.meta.url));
cpSync(new URL("../../../apps/ui-shared/read-deadline.js", import.meta.url), new URL("../dist/browser/read-deadline.js", import.meta.url));
cpSync(new URL("../src/i18n", import.meta.url), new URL("../dist/browser/i18n", import.meta.url), { recursive: true });

for (const file of ["notices.js", "feedback-primitives.js", "startup-shell.js"]) {
  cpSync(new URL(`../../ui-shared/${file}`, import.meta.url), new URL(`../dist/browser/${file}`, import.meta.url));
}
