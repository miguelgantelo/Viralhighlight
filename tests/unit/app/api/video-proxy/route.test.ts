import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/video-proxy/route'

function proxyRequest(url: string): NextRequest {
    const target = new URL('http://localhost/api/video-proxy')
    target.searchParams.set('url', url)
    return new NextRequest(target)
}

describe('/api/video-proxy host allowlist (SEC-002)', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it.each([
        'https://a.tiktok-cdn.evil.com/v.mp4',
        'https://tiktok-cdn.attacker.net/v.mp4',
        'https://tiktok-cdn.com.evil.com/v.mp4',
        'https://evil.com/tiktok-cdn.com/v.mp4',
    ])('rejects %s with 403 and never fetches', async url => {
        const fetchSpy = vi.fn()
        vi.stubGlobal('fetch', fetchSpy)

        const response = await GET(proxyRequest(url))

        expect(response.status).toBe(403)
        expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('allows a real tiktok-cdn.com host and fetches it', async () => {
        const fetchSpy = vi
            .fn()
            .mockResolvedValue(new Response('video-bytes', { status: 200, headers: { 'content-type': 'video/mp4' } }))
        vi.stubGlobal('fetch', fetchSpy)

        const response = await GET(proxyRequest('https://v16.tiktok-cdn.com/v.mp4'))

        expect(response.status).toBe(200)
        expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
})
