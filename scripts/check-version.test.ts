import { describe, expect, it } from 'vitest';
import { compareVersions, versionBumpProblem } from './check-version';

describe('compareVersions', () => {
  it('orders versions by semver, numerically', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('0.3.5', '0.3.5')).toBe(0);
    expect(compareVersions('1.0.0', '0.99.99')).toBeGreaterThan(0);
  });

  it('ranks a release above its pre-releases, and pre-releases by their numbers', () => {
    expect(compareVersions('0.4.0', '0.4.0-dev.3')).toBeGreaterThan(0);
    expect(compareVersions('0.4.0-dev.10', '0.4.0-dev.2')).toBeGreaterThan(0);
    expect(compareVersions('0.4.0-dev.0', '0.3.9')).toBeGreaterThan(0);
    expect(compareVersions('0.4.0-dev', '0.4.0-dev.1')).toBeLessThan(0);
  });

  it('refuses something that is not a version', () => {
    expect(() => compareVersions('v0.4.0', '0.3.0')).toThrow(/isn't a version/);
  });
});

describe('versionBumpProblem', () => {
  it('accepts a pre-release bump on dev and a release bump on main', () => {
    expect(versionBumpProblem('0.4.0-dev.1', '0.4.0-dev.0', 'dev')).toBeNull();
    expect(versionBumpProblem('0.4.0-dev.0', '0.3.4', 'dev')).toBeNull();
    expect(versionBumpProblem('0.3.5', '0.3.4', 'main')).toBeNull();
    expect(versionBumpProblem('0.4.0', '0.3.5', 'main')).toBeNull();
    expect(versionBumpProblem('0.1.0', '', 'main')).toBeNull();
  });

  it('refuses a missing bump, a release on dev and a pre-release on main', () => {
    expect(versionBumpProblem('0.4.0-dev.1', '0.4.0-dev.1', 'dev')).toMatch(/must be higher/);
    expect(versionBumpProblem('0.3.5', '0.3.4', 'dev')).toMatch(/pre-release version/);
    expect(versionBumpProblem('0.4.0-dev.2', '0.3.4', 'main')).toMatch(/release version/);
    expect(versionBumpProblem('0.3.4', '0.3.4', 'main')).toMatch(/must be higher/);
  });

  it('refuses a pre-release on dev that belongs to a version already released', () => {
    expect(versionBumpProblem('0.4.0-dev.4', '0.4.0-dev.3', 'dev', '0.4.0')).toMatch(/latest release, 0\.4\.0/);
    expect(versionBumpProblem('0.3.5-dev.0', '0.3.4', 'dev', '0.3.5')).toMatch(/latest release/);
    expect(versionBumpProblem('0.5.0-dev.0', '0.4.0', 'dev', '0.4.0')).toBeNull();
  });
});
