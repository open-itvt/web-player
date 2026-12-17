import Hls from 'hls.js'
import type { ProofRequester } from '../lib/keyProof'

type Ctx = { type?: string; url: string; headers?: Record<string, string> }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LoaderCtor = new (config: any) => any

/**
 * Loader hls.js: żądania KLUCZA AES-128 (context.type === 'key') czekają na podpisane nagłówki od hosta,
 * wszystko inne (manifesty, segmenty) idzie bez zmian. Klucze tylko z `keyOrigin`.
 */
export function withKeyProof(request: ProofRequester, keyOrigin: string, Base: LoaderCtor = Hls.DefaultConfig.loader as unknown as LoaderCtor): LoaderCtor {
  return class KeyProofLoader extends Base {
    private cancelled = false

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    load(context: Ctx, config: any, callbacks: any): void {
      let sameOrigin = false
      try {
        sameOrigin = new URL(context.url).origin === keyOrigin
      } catch {
        /* zły adres → bez dowodu */
      }
      if (context.type !== 'key' || !sameOrigin) return super.load(context, config, callbacks)
      request(context.url).then((headers) => {
        if (this.cancelled) return
        if (headers) context.headers = { ...context.headers, ...headers }
        super.load(context, config, callbacks)
      })
    }

    abort(): void {
      this.cancelled = true
      super.abort()
    }

    destroy(): void {
      this.cancelled = true
      super.destroy()
    }
  }
}
