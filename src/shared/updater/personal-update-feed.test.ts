import { expect, it } from 'vitest'
import { releaseUpdateFeedUrl } from './personal-update-feed'

it('routes an installed personal build to the fork’s update feed', () => {
  expect(releaseUpdateFeedUrl('2.0.0-personal.1796897112611.ddfb5995c27d')).toBe(
    'https://github.com/Aues6uen11Z/orca/releases/latest/download'
  )
  expect(releaseUpdateFeedUrl('2.0.0')).toBe(
    'https://github.com/stablyai/orca/releases/latest/download'
  )
})
