import { keys, useQuery } from '../data'
import { ReviewAndStartAPI, type NewShoot } from '../services/api'

/** The offer is optional on Home: a failed read shows nothing rather than an error. */
const readNewShoot = (): Promise<{ shoot: NewShoot | null }> =>
  ReviewAndStartAPI.newShoot().catch(() => ({ shoot: null }))

/** The photos found on sync since the last run, when there are any. */
export function useNewShoot(): NewShoot | null {
  return useQuery(keys.newShoot(), readNewShoot, { initialValue: { shoot: null } }).shoot
}
