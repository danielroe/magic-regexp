import { semver } from './semver'

export function parseVersion(input: string) {
  const match = input.match(semver)
  if (!match)
    return null

  const major: string = match.groups.major
  const prerelease: string | undefined = match.groups.prerelease
  // @ts-expect-error: the pattern has no group called build
  const build = match.groups.build

  return { major, prerelease, build }
}
