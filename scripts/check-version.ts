// Checks a pull request's version bump in CI (#161): to dev, a pre-release above dev's version and the latest release
// (e.g. 0.4.0-dev.2 after 0.4.0-dev.1); to main, a plain version above the latest release tag (e.g. 0.3.5 or 0.4.0).
//   node scripts/check-version.ts <version> <previous version or ""> <dev|main> [latest release, for dev]
import { pathToFileURL } from 'node:url';

/** A version's parts: major, minor, patch, and its pre-release identifiers (none for a release). */
const parseVersion = (version: string) => {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version);
  if (!match) throw new Error(`"${version}" isn't a version like 1.2.3 or 1.2.3-dev.4.`);
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], preRelease: match[4]?.split('.') ?? [] };
};

/** Compare two pre-release identifiers by semver's rules: numbers numerically and below words, words alphabetically. */
const compareIdentifiers = (a: string, b: string) => {
  const aNumber = /^\d+$/.test(a), bNumber = /^\d+$/.test(b);
  if (aNumber && bNumber) return Number(a) - Number(b);
  if (aNumber !== bNumber) return aNumber ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Negative, zero or positive as version `a` is below, equal to or above `b`, by semver (a release ranks above its pre-releases). */
export const compareVersions = (a: string, b: string): number => {
  const left = parseVersion(a), right = parseVersion(b);
  for (let i = 0; i < 3; i += 1) if (left.core[i] !== right.core[i]) return left.core[i] - right.core[i];
  if (!left.preRelease.length || !right.preRelease.length) return right.preRelease.length - left.preRelease.length;
  for (let i = 0; i < Math.min(left.preRelease.length, right.preRelease.length); i += 1) {
    const order = compareIdentifiers(left.preRelease[i], right.preRelease[i]);
    if (order !== 0) return order;
  }
  return left.preRelease.length - right.preRelease.length;
};

/**
 * Why `version` isn't a valid bump from `previous` for a pull request to `branch`, or null if it is. On dev it must also
 * be above `latestRelease`, so a pre-release never belongs to a version that is already out.
 */
export const versionBumpProblem = (version: string, previous: string, branch: 'dev' | 'main', latestRelease = ''): string | null => {
  const preRelease = parseVersion(version).preRelease.length > 0;
  if (branch === 'dev' && !preRelease) return `Pull requests to dev bump a pre-release version, e.g. npm version prerelease --preid dev; ${version} isn't one.`;
  if (branch === 'main' && preRelease) return `Pull requests to main carry a release version, e.g. npm version minor or patch; ${version} is a pre-release.`;
  if (previous && compareVersions(version, previous) <= 0) return `The version ${version} must be higher than ${previous}.`;
  if (branch === 'dev' && latestRelease && compareVersions(version, latestRelease) <= 0) {
    return `The version ${version} must be higher than the latest release, ${latestRelease}: start the next line with npm version preminor --preid dev.`;
  }
  return null;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [version, previous = '', branch, latestRelease = ''] = process.argv.slice(2);
  if (branch !== 'dev' && branch !== 'main') throw new Error('Usage: node scripts/check-version.ts <version> <previous> <dev|main>');
  const problem = versionBumpProblem(version, previous, branch, latestRelease);
  if (problem) {
    console.log(`::error::${problem}`);
    process.exit(1);
  }
  console.log(`Version ${version} is higher than ${previous || 'any release so far'}.`);
}
