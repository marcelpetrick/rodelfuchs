// SPDX-License-Identifier: GPL-3.0-or-later
// The two SBOM formats of a release. npm makes both from the same lock file; this file repairs
// and checks them, so that a broken or incomplete SBOM stops the build.

/** The file names on the public page, in the zip and on the release page. */
export const SBOM_FILES = { spdx: 'sbom.spdx.json', cyclonedx: 'sbom.cdx.json' } as const;
export type SbomFormat = keyof typeof SBOM_FILES;

interface SpdxPackage {
  name: string;
  SPDXID: string;
  versionInfo: string;
  licenseDeclared?: string;
}
export interface Spdx {
  spdxVersion: string;
  SPDXID: string;
  documentDescribes: string[];
  packages: SpdxPackage[];
  relationships: { spdxElementId: string; relatedSpdxElement: string; relationshipType: string }[];
}

interface Component {
  name: string;
  version: string;
  'bom-ref': string;
  purl?: string;
  licenses?: unknown[];
}
export interface CycloneDx {
  bomFormat: string;
  specVersion: string;
  serialNumber: string;
  metadata: { component: Component };
  components: Component[];
  dependencies: { ref: string; dependsOn?: string[] }[];
}

const ID = /^SPDXRef-[A-Za-z0-9.-]+$/;

/** SPDX allows only letters, digits, "." and "-" in an id. npm also writes "_". */
export function repairSpdx(sbom: Spdx): Spdx {
  const id = (value: string): string => value.replace(/[^A-Za-z0-9.-]/g, '-');
  return {
    ...sbom,
    documentDescribes: sbom.documentDescribes.map(id),
    packages: sbom.packages.map((item) => ({ ...item, SPDXID: id(item.SPDXID) })),
    relationships: sbom.relationships.map((item) => ({
      ...item,
      spdxElementId: id(item.spdxElementId),
      relatedSpdxElement: id(item.relatedSpdxElement),
    })),
  };
}

/** npm names the project after its folder. A clone can have any folder name. */
export function repairCycloneDx(sbom: CycloneDx, name: string): CycloneDx {
  const root = sbom.metadata.component;
  const wrong = root['bom-ref'];
  const right = `${name}@${root.version}`;
  const ref = (value: string): string => (value === wrong ? right : value);
  const component = { ...root, name, 'bom-ref': right };
  if (root.purl) component.purl = `pkg:npm/${right}`;
  return {
    ...sbom,
    metadata: { ...sbom.metadata, component },
    dependencies: sbom.dependencies.map((item) => ({
      ...item,
      ref: ref(item.ref),
      ...(item.dependsOn && { dependsOn: item.dependsOn.map(ref) }),
    })),
  };
}

function need(condition: boolean, problem: string): void {
  if (!condition) throw new Error(`SBOM: ${problem}`);
}

function needUnique(ids: string[], format: string): Set<string> {
  const known = new Set(ids);
  need(known.size === ids.length, `${format} uses an id twice`);
  return known;
}

/** Returns "name@version" of everything in the list, sorted. */
export function checkSpdx(sbom: Spdx): string[] {
  need(sbom.spdxVersion === 'SPDX-2.3', `${sbom.spdxVersion} is not SPDX-2.3`);
  const ids = needUnique(
    sbom.packages.map((item) => item.SPDXID),
    'SPDX',
  );
  for (const id of ids) need(ID.test(id), `the SPDX id ${id} is not allowed`);
  ids.add(sbom.SPDXID);
  const used = sbom.relationships.flatMap((item) => [item.spdxElementId, item.relatedSpdxElement]);
  for (const id of [...sbom.documentDescribes, ...used]) {
    need(ids.has(id), `SPDX names ${id}, but does not list it`);
  }
  for (const { name, licenseDeclared = 'NOASSERTION' } of sbom.packages) {
    need(licenseDeclared !== 'NOASSERTION', `SPDX gives no licence for ${name}`);
  }
  return sbom.packages.map((item) => `${item.name}@${item.versionInfo}`).sort();
}

/** Returns "name@version" of everything in the list, sorted. */
export function checkCycloneDx(sbom: CycloneDx): string[] {
  need(sbom.bomFormat === 'CycloneDX', 'the second file is not CycloneDX');
  need(/^1\.\d+$/.test(sbom.specVersion), `unknown CycloneDX version ${sbom.specVersion}`);
  need(/^urn:uuid:[0-9a-f-]{36}$/.test(sbom.serialNumber), 'CycloneDX has no serial number');
  const all = [sbom.metadata.component, ...sbom.components];
  const refs = needUnique(
    all.map((item) => item['bom-ref']),
    'CycloneDX',
  );
  for (const { ref, dependsOn = [] } of sbom.dependencies) {
    for (const id of [ref, ...dependsOn]) {
      need(refs.has(id), `CycloneDX names ${id}, but does not list it`);
    }
  }
  for (const { name, licenses = [] } of all) {
    need(licenses.length > 0, `CycloneDX gives no licence for ${name}`);
  }
  return all.map((item) => `${item.name}@${item.version}`).sort();
}

/** Both files must list the same things, among them each wanted "name@version". */
export function compareSboms(spdx: string[], cyclonedx: string[], wanted: string[]): void {
  need(spdx.join('\n') === cyclonedx.join('\n'), 'SPDX and CycloneDX list different packages');
  for (const item of wanted) need(spdx.includes(item), `${item} is missing`);
}
