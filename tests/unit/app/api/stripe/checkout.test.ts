import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const PRO_MONTHLY = 'price_test_monthly'
const PRO_YEARLY = 'price_test_yearly'
const CREDIT_PACK = 'price_1T9UC00W42iTwDzWOmMcGDp0'

const sessionCreate = vi.fn()

vi.mock('next-auth', () => ({
    getServerSession: vi.fn(async () => ({
        user: { id: 'user_1', email: 'u@example.com', stripeCustomerId: 'cus_1' },
    })),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/db', () => ({ sql: vi.fn() }))
vi.mock('@/lib/stripe', () => ({
    stripe: {
        checkout: { sessions: { create: (...args: unknown[]) => sessionCreate(...args) } },
        customers: { create: vi.fn() },
    },
}))

import { POST } from '@/app/api/stripe/checkout/route'

function checkoutRequest(body: unknown): NextRequest {
    return new NextRequest('http://localhost/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
}

describe('/api/stripe/checkout price allowlist (SEC-001)', () => {
    beforeEach(() => {
        sessionCreate.mockReset()
        sessionCreate.mockResolvedValue({ url: 'https://checkout.stripe.com/test' })
        process.env.STRIPE_PRICE_MONTHLY = PRO_MONTHLY
        process.env.STRIPE_PRICE_YEARLY = PRO_YEARLY
    })

    it.each([PRO_MONTHLY, PRO_YEARLY, CREDIT_PACK])('accepts sold price %s', async priceId => {
        const response = await POST(checkoutRequest({ priceId }))

        expect(response.status).toBe(200)
        expect(sessionCreate).toHaveBeenCalledTimes(1)
    })

    it('rejects an arbitrary recurring price with 400 and creates no session', async () => {
        const response = await POST(checkoutRequest({ priceId: 'price_cheap_other_product' }))

        expect(response.status).toBe(400)
        expect(sessionCreate).not.toHaveBeenCalled()
    })

    it('rejects a missing priceId with 400', async () => {
        const response = await POST(checkoutRequest({}))

        expect(response.status).toBe(400)
        expect(sessionCreate).not.toHaveBeenCalled()
    })
})
