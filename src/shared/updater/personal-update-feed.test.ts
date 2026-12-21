import { expect, it } from 'vitest'
import { releaseUpdateFeedUrl } from './personal-update-feed'
import { getReleaseNotesUrlForVersion } from './release-channel'

it('routes an installed personal build to the fork’s update feed', () => {
  expect(releaseUpdateFeedUrl('2.0.0-personal.1796897112611.ddfb5995c27d')).toBe(
    'https://github.com/Aues6uen11Z/orca/releases/latest/download'
  )
  expect(releaseUpdateFeedUrl('2.0.0')).toBe(
    'https://github.com/stablyai/orca/releases/latest/download'
  )
})

it('routes personal release notes to the fork release tagged with the built commit', () => {
  expect(getReleaseNotesUrlForVersion('2.0.0-personal.1797602792965.a952fdb2041d')).toBe(
    'https://github.com/Aues6uen11Z/orca/releases/tag/personal-a952fdb2041d'
  )
  expect(getReleaseNotesUrlForVersion('2.0.0')).toBe(
    'https://github.com/stablyai/orca/releases/tag/v2.0.0'
  )
})
