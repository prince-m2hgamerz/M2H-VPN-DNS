const fs = require('fs');
const path = require('path');

// Legacy third-party endpoints, old-author identities, retired signing metadata
// and revoked keys that must never appear in a shipped M.2.H VPN & DNS binary.
const forbidden = [
  'hasibm.com',
  'hasib_on',
  'HM-dev3',
  'api.ipify.org',
  't.me/hasib',
  'x.com/hasib',
  'tiktok.com/@hasib',
  'facebook.com/share/19vHjuY2Ys',
  'vesper/version.json',
  'vesper.exe',
  'HMdev.Vesper',
  'VesperVpnService',
  'VesperGateNative',
  'VesperKeystore',
  'Vesper Android',
  'VESPER-R',
  'vesper-release',
  'VESPER_',
  '7056bbde78fed6360bfe019914defcd90a2c3c20f30369a78d1d8b7a2f153c88',
  'cc3a561d97f5be7cb0c3386edd818dab16a1f9db886128f07b2af6da4db972e5',
  'c6d3eb1b13298088aaeb0e1c5e8b61f4204a4c9d6e67b3e783d7a351925d5aea',
  'd616e4de',
];

// The only old-name occurrences allowed in shipped code are the pinned
// third-party io.vesper.libbox binary-compatibility namespace and the build
// workspace path embedded in Dart AOT metadata.
const brandAllows = [
  /io[._/]vesper/gi,
  /Default(?:%20| )Project[\\/]+Vesper[\\/]/gi,
];

function collectFiles(target, output) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(target).sort()) {
      collectFiles(path.join(target, entry), output);
    }
  } else if (stat.isFile()) {
    output.push(target);
  }
}

function printableRuns(buffer, minimum) {
  const runs = [];
  let start = -1;
  for (let index = 0; index <= buffer.length; index += 1) {
    const byte = index < buffer.length ? buffer[index] : 0;
    const printable = byte >= 0x20 && byte <= 0x7e;
    if (printable && start < 0) {
      start = index;
    } else if (!printable && start >= 0) {
      if (index - start >= minimum) {
        runs.push(buffer.toString('latin1', start, index));
      }
      start = -1;
    }
  }
  return runs;
}

const targets = [];
for (const argument of process.argv.slice(2)) {
  collectFiles(argument, targets);
}

if (targets.length === 0) {
  console.error('usage: node qa_strings_audit.js <file-or-directory> [...]');
  process.exit(2);
}

let failures = 0;
for (const file of targets) {
  const buffer = fs.readFileSync(file);
  const found = forbidden.filter((needle) => buffer.includes(Buffer.from(needle, 'latin1')));
  const runs = printableRuns(buffer, 4);
  const urls = printableRuns(buffer, 8).filter((run) => /https?:\/\//i.test(run));
  const legacyUrls = urls.filter((run) => /hasibm|hasib_on|HM-dev3|vesper[.-]release|vesper\.exe|api\.ipify|vesper\/version/i.test(run));
  const brandHits = [];
  let allowedBrand = 0;
  for (const run of runs) {
    if (!/vesper/i.test(run)) {
      continue;
    }
    let remainder = run;
    for (const allow of brandAllows) {
      remainder = remainder.replace(allow, '');
    }
    if (/vesper/i.test(remainder)) {
      brandHits.push(run);
    } else {
      allowedBrand += 1;
    }
  }
  const b = path.basename(file);
  console.log(`== ${file}`);
  console.log(`   forbidden_plaintext: ${found.length ? found.join(', ') : 'none'}`);
  console.log(`   legacy_url_strings: ${legacyUrls.length} (url-like total: ${urls.length})`);
  console.log(`   disallowed_old_brand_runs: ${brandHits.length} (allowlisted io.vesper/path runs: ${allowedBrand})`);
  if (found.length > 0 || legacyUrls.length > 0 || brandHits.length > 0) {
    for (const sample of legacyUrls.concat(brandHits).slice(0, 5)) {
      console.log(`   sample: ${sample.slice(0, 160)}`);
    }
    failures += 1;
  }
}
if (failures > 0) {
  process.exitCode = 1;
}
