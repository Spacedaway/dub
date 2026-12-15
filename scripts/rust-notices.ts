import {execFileSync} from 'node:child_process';
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import process from 'node:process';

type CargoPackage = {
  id: string;
  name: string;
  version: string;
  license: string | null;
  license_file: string | null;
  authors: Array<string>;
  repository: string | null;
  manifest_path: string;
};

type CargoMetadata = {
  packages: Array<CargoPackage>;
  resolve: {root: string};
};

const manifestPath = 'src-tauri/Cargo.toml';
const outputPath = 'src-tauri/target/licences/rust.txt';
const targets = [
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
  'x86_64-pc-windows-msvc',
];
const licenceFileName = /^(licence|license|copying|copyright|notice)/i;
const allowedLicences = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CC0-1.0',
  'CDLA-Permissive-2.0',
  'ISC',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'Unicode-3.0',
  'Unlicense',
  'Zlib',
]);

const packages = shippedPackages();
const disallowed = packages.filter(
  cargoPackage =>
    cargoPackage.license === null || !isAllowed(cargoPackage.license)
);
if (disallowed.length > 0) {
  console.error(
    `These crates' licences aren't on the allowed list:\n${disallowed.map(cargoPackage => `- ${label(cargoPackage)}: ${cargoPackage.license ?? 'none given'}`).join('\n')}`
  );
  process.exit(1);
}

const cratesByText = new Map<string, Array<CargoPackage>>();
const cratesWithoutFiles: Array<CargoPackage> = [];
for (const cargoPackage of packages) {
  const texts = licenceTexts(cargoPackage);
  if (texts.length === 0) cratesWithoutFiles.push(cargoPackage);
  for (const text of texts)
    cratesByText.set(text, [...(cratesByText.get(text) ?? []), cargoPackage]);
}

mkdirSync(path.dirname(outputPath), {recursive: true});
writeFileSync(outputPath, notices(cratesByText, cratesWithoutFiles));
if (cratesWithoutFiles.length > 0)
  console.warn(
    `${cratesWithoutFiles.length} crates publish no licence file, so only their licence and authors are listed: ${cratesWithoutFiles.map(label).join(', ')}`
  );

function shippedPackages(): Array<CargoPackage> {
  const metadata = JSON.parse(
    cargo(['metadata', '--format-version=1', '--locked'])
  ) as CargoMetadata;
  const packagesByLabel = new Map(
    metadata.packages
      .filter(cargoPackage => cargoPackage.id !== metadata.resolve.root)
      .map(cargoPackage => [label(cargoPackage), cargoPackage])
  );
  const shipped = new Set<CargoPackage>();
  for (const target of targets) {
    const lines = cargo([
      'tree',
      '--locked',
      `--target=${target}`,
      '--edges=normal',
      '--prefix=none',
      '--format={p}',
    ]).split('\n');
    for (const line of lines) {
      const [, name, version] = /^(\S+) v(\S+)/.exec(line) ?? [];
      const cargoPackage = packagesByLabel.get(`${name} ${version}`);
      if (cargoPackage) shipped.add(cargoPackage);
    }
  }
  return [...shipped].sort((left, right) =>
    label(left).localeCompare(label(right))
  );
}

function cargo(commandArguments: Array<string>): string {
  return execFileSync(
    'cargo',
    [...commandArguments, `--manifest-path=${manifestPath}`],
    {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024}
  );
}

function licenceTexts(cargoPackage: CargoPackage): Array<string> {
  const directory = path.dirname(cargoPackage.manifest_path);
  const fileNames = readdirSync(directory, {withFileTypes: true})
    .filter(entry => entry.isFile() && licenceFileName.test(entry.name))
    .map(entry => entry.name);
  const paths = new Set(
    fileNames.map(fileName => path.join(directory, fileName))
  );
  if (cargoPackage.license_file !== null)
    paths.add(path.resolve(directory, cargoPackage.license_file));
  return [...paths]
    .sort()
    .map(filePath => readFileSync(filePath, 'utf8').trim());
}

function isAllowed(expression: string): boolean {
  const tokens = expression
    .replaceAll('/', ' OR ')
    .replaceAll('(', ' ( ')
    .replaceAll(')', ' ) ')
    .split(/\s+/)
    .filter(token => token !== '');
  let position = 0;

  function either(): boolean {
    let allowed = both();
    while (tokens[position] === 'OR') {
      position += 1;
      allowed = both() || allowed;
    }
    return allowed;
  }

  function both(): boolean {
    let allowed = single();
    while (tokens[position] === 'AND') {
      position += 1;
      allowed = single() && allowed;
    }
    return allowed;
  }

  function single(): boolean {
    const token = tokens[position++];
    if (token === '(') {
      const allowed = either();
      position += 1;
      return allowed;
    }
    if (tokens[position] === 'WITH') position += 2;
    return token !== undefined && allowedLicences.has(token);
  }

  return either() && position === tokens.length;
}

function notices(
  cratesByText: ReadonlyMap<string, Array<CargoPackage>>,
  cratesWithoutFiles: Array<CargoPackage>
): string {
  const sections = [...cratesByText].map(([text, crates]) =>
    [
      '-'.repeat(80),
      'Used by:',
      ...crates.map(cargoPackage => `- ${described(cargoPackage)}`),
      '',
      text,
    ].join('\n')
  );
  if (cratesWithoutFiles.length > 0)
    sections.push(
      [
        '-'.repeat(80),
        'These crates publish no licence file. Each is under the licence named here; the full texts are at https://spdx.org/licenses/.',
        '',
        ...cratesWithoutFiles.map(
          cargoPackage =>
            `- ${described(cargoPackage)}: ${cargoPackage.license}${cargoPackage.authors.length > 0 ? `, by ${cargoPackage.authors.join(', ')}` : ''}`
        ),
      ].join('\n')
    );
  return `${[
    'Licences of the Rust crates in Dub\n==================================',
    ...sections,
  ].join('\n\n')}\n`;
}

function label(cargoPackage: CargoPackage): string {
  return `${cargoPackage.name} ${cargoPackage.version}`;
}

function described(cargoPackage: CargoPackage): string {
  return cargoPackage.repository === null
    ? label(cargoPackage)
    : `${label(cargoPackage)} (${cargoPackage.repository})`;
}
