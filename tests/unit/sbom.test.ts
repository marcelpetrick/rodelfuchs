// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  checkCycloneDx,
  checkSpdx,
  compareSboms,
  repairCycloneDx,
  repairSpdx,
  type CycloneDx,
  type Spdx,
} from '#scripts/sbom';

const spdx = (change: Partial<Spdx> = {}): Spdx => ({
  spdxVersion: 'SPDX-2.3',
  SPDXID: 'SPDXRef-DOCUMENT',
  documentDescribes: ['SPDXRef-app'],
  packages: [
    { name: 'app', SPDXID: 'SPDXRef-app', versionInfo: '1.0.0', licenseDeclared: 'MIT' },
    { name: 'a_b', SPDXID: 'SPDXRef-a_b', versionInfo: '2.0.0', licenseDeclared: 'MIT' },
  ],
  relationships: [
    {
      spdxElementId: 'SPDXRef-DOCUMENT',
      relatedSpdxElement: 'SPDXRef-app',
      relationshipType: 'DESCRIBES',
    },
    {
      spdxElementId: 'SPDXRef-a_b',
      relatedSpdxElement: 'SPDXRef-app',
      relationshipType: 'DEPENDENCY_OF',
    },
  ],
  ...change,
});
const licenses = [{ license: { id: 'MIT' } }];
const app = { name: 'app', version: '1.0.0', 'bom-ref': 'app@1.0.0', licenses };
const part = { name: 'a_b', version: '2.0.0', 'bom-ref': 'a_b@2.0.0', licenses };
const cyclonedx = (change: Partial<CycloneDx> = {}): CycloneDx => ({
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: 'urn:uuid:8524ca16-08e3-4699-a14e-9c06e8aaf5ce',
  metadata: { component: app },
  components: [part],
  dependencies: [{ ref: 'app@1.0.0', dependsOn: ['a_b@2.0.0'] }, { ref: 'a_b@2.0.0' }],
  ...change,
});

describe('CycloneDX from a clone with another folder name', () => {
  it('gets the name of the project, also in the dependencies', () => {
    const purl = 'pkg:npm/clone@1.0.0';
    const clone = { ...app, name: 'clone', 'bom-ref': 'clone@1.0.0', purl };
    const wrong = cyclonedx({
      metadata: { component: clone },
      dependencies: [{ ref: 'clone@1.0.0', dependsOn: ['a_b@2.0.0'] }, { ref: 'a_b@2.0.0' }],
    });
    const right = repairCycloneDx(wrong, 'app');
    expect(checkCycloneDx(right)).toEqual(['a_b@2.0.0', 'app@1.0.0']);
    expect(right.metadata.component.purl).toBe('pkg:npm/app@1.0.0');
    expect(right.dependencies).toEqual(cyclonedx().dependencies);
    expect(repairCycloneDx(cyclonedx(), 'app')).toEqual(cyclonedx());
  });
});

describe('SPDX', () => {
  it('gets ids that the standard allows, also in the relationships', () => {
    expect(() => checkSpdx(spdx())).toThrow('SPDXRef-a_b is not allowed');
    const repaired = repairSpdx(spdx());
    expect(checkSpdx(repaired)).toEqual(['a_b@2.0.0', 'app@1.0.0']);
    expect(repaired.relationships[1]?.spdxElementId).toBe('SPDXRef-a-b');
    expect(repaired.packages[1]?.name).toBe('a_b');
  });

  it('refuses a broken list', () => {
    const good = repairSpdx(spdx());
    const [first] = good.packages;
    if (!first) throw new Error('no package');
    expect(() => checkSpdx({ ...good, spdxVersion: 'SPDX-3.0' })).toThrow('not SPDX-2.3');
    expect(() => checkSpdx({ ...good, packages: [first, first] })).toThrow('twice');
    expect(() => checkSpdx({ ...good, packages: [first] })).toThrow('does not list it');
    const bare = { ...first, licenseDeclared: 'NOASSERTION' };
    expect(() => checkSpdx({ ...good, packages: [bare], relationships: [] })).toThrow('no licence');
  });
});

describe('CycloneDX', () => {
  it('lists the page and its parts', () => {
    expect(checkCycloneDx(cyclonedx())).toEqual(['a_b@2.0.0', 'app@1.0.0']);
  });

  it.each([
    [{ bomFormat: 'SPDX' }, 'not CycloneDX'],
    [{ specVersion: '2' }, 'unknown CycloneDX version'],
    [{ serialNumber: '' }, 'no serial number'],
    [{ components: [part, part] }, 'twice'],
    [{ components: [] }, 'does not list it'],
    [{ components: [{ ...part, licenses: [] }] }, 'no licence'],
  ])('refuses %o', (change, problem) => {
    expect(() => checkCycloneDx(cyclonedx(change))).toThrow(problem);
  });
});

describe('both files', () => {
  it('must agree and name every wanted package', () => {
    expect(() => compareSboms(['a@1'], ['a@1'], ['a@1'])).not.toThrow();
    expect(() => compareSboms(['a@1'], ['a@2'], [])).toThrow('different');
    expect(() => compareSboms(['a@1'], ['a@1'], ['b@1'])).toThrow('b@1 is missing');
  });
});
