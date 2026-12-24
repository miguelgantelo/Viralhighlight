/**
 * Streaming video proxy for Instagram/TikTok CDN videos.
 *
 * Edge Runtime: no 4.5MB body limit, streams directly to the browser.
 * Sets Referer: instagram.com so CDN doesn't reject the request.
 * Supports Range requests for seeking.
 */
import { NextRequest } from 'next/server'

export const runtime = 'edge'

const ALLOWED_HOSTS = [
    /\.cdninstagram\.com$/,
    /\.fbcdn\.net$/,
    /\.tiktokcdn\.com$/,
    /^(?:[a-z0-9-]+\.)*tiktok-cdn\.com$/,
]

function isAllowed(url: string): boolean {
    try {
        const { hostname } = new URL(url)
        return ALLOWED_HOSTS.some(re => re.test(hostname))
    } catch {
        return false
    }
}

export async function GET(req: NextRequest) {
    const raw = req.nextUrl.searchParams.get('url')
    if (!raw) return new Response('', { status: 400 })

    const url = decodeURIComponent(raw)
    if (!isAllowed(url)) return new Response('', { status: 403 })

    const headers: Record<string, string> = {
        Referer: 'https://www.instagram.com/',
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    }

    // Forward Range header for seeking
    const range = req.headers.get('range')
    if (range) headers['Range'] = range

    try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
        if (!res.ok && res.status !== 206) return new Response('', { status: res.status })

        const responseHeaders = new Headers()
        responseHeaders.set('Content-Type', res.headers.get('content-type') || 'video/mp4')
        responseHeaders.set('Cache-Control', 'public, max-age=3600')
        responseHeaders.set('Accept-Ranges', 'bytes')

        // Forward content-length and content-range for Range requests
        const cl = res.headers.get('content-length')
        if (cl) responseHeaders.set('Content-Length', cl)
        const cr = res.headers.get('content-range')
        if (cr) responseHeaders.set('Content-Range', cr)

        return new Response(res.body, {
            status: res.status,
            headers: responseHeaders,
        })
    } catch {
        return new Response('', { status: 502 })
    }
}
