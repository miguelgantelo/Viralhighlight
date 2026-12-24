import { POST } from '@/app/api/stripe/checkout/route'
import { getServerSession } from 'next-auth'
import { stripe } from '@/lib/stripe'
import { sql } from '@/lib/db'
import { createMockSession, mockGetServerSession } from '../lib/test-client'
import { testDb, resetTestDb, createTestUser } from '../lib/db.mock'

const PRO_PRICE = 'price_test_pro'
process.env.STRIPE_PRICE_MONTHLY = PRO_PRICE

jest.mock('next-auth')
jest.mock('@/lib/stripe')
jest.mock('@/lib/db')

describe('/api/stripe/checkout', () => {
    beforeEach(() => {
        resetTestDb()
        jest.clearAllMocks()
    })

    describe('Authentication', () => {
        it('returns 401 when user is not authenticated', async () => {
            mockGetServerSession(null)

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(401)
            expect(await response.json()).toEqual({ error: 'Unauthorized' })
        })
    })

    describe('Stripe Customer Management', () => {
        it('creates Stripe customer if user has no customer ID', async () => {
            const session = createMockSession({ user: { stripeCustomerId: null } })
            mockGetServerSession(session)

            const newCustomerId = 'cus_new_test'
            ;(stripe.customers.create as jest.Mock).mockResolvedValue({
                id: newCustomerId,
                email: session.user.email,
            })

            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: 'https://checkout.stripe.com/test',
            })

            ;(sql as jest.Mock).mockResolvedValueOnce(undefined) // UPDATE users

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(200)

            // Verify customer creation
            expect(stripe.customers.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    email: session.user.email,
                    metadata: { userId: session.user.id },
                })
            )

            // Verify customer ID was saved
            expect(sql).toHaveBeenCalledWith(expect.stringContaining('UPDATE users'))
        })

        it('reuses existing Stripe customer ID', async () => {
            const existingCustomerId = 'cus_existing'
            const session = createMockSession({ user: { stripeCustomerId: existingCustomerId } })
            mockGetServerSession(session)

            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: 'https://checkout.stripe.com/test',
            })

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(200)

            // Verify no new customer was created
            expect(stripe.customers.create).not.toHaveBeenCalled()

            // Verify existing customer was used
            expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    customer: existingCustomerId,
                })
            )
        })
    })

    describe('Checkout Session Creation', () => {
        it('creates subscription session for pro plan', async () => {
            const session = createMockSession({ user: { stripeCustomerId: 'cus_test' } })
            mockGetServerSession(session)

            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: 'https://checkout.stripe.com/test',
            })

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE, locale: 'en' }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(200)

            expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    mode: 'subscription',
                    line_items: [{ price: PRO_PRICE, quantity: 1 }],
                    subscription_data: {
                        metadata: { userId: session.user.id },
                    },
                })
            )
        })

        it('creates payment session for credit pack', async () => {
            const session = createMockSession({ user: { stripeCustomerId: 'cus_test' } })
            mockGetServerSession(session)

            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: 'https://checkout.stripe.com/test',
            })

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: process.env.STRIPE_CREDIT_PACK_PRICE_ID }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(200)

            expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    mode: 'payment',
                    metadata: expect.objectContaining({
                        userId: session.user.id,
                        kind: 'credit_pack',
                    }),
                })
            )
        })

        it('includes correct locale in success/cancel URLs', async () => {
            const session = createMockSession({ user: { stripeCustomerId: 'cus_test' } })
            mockGetServerSession(session)

            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: 'https://checkout.stripe.com/test',
            })

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE, locale: 'es' }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(200)

            expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    success_url: expect.stringContaining('/es/dashboard'),
                    cancel_url: expect.stringContaining('/es/pricing'),
                })
            )
        })
    })

    describe('Response Format', () => {
        it('returns checkout URL on success', async () => {
            const session = createMockSession({ user: { stripeCustomerId: 'cus_test' } })
            mockGetServerSession(session)

            const checkoutUrl = 'https://checkout.stripe.com/test123'
            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: checkoutUrl,
            })

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            const response = await POST(request as any)
            const data = await response.json()

            expect(response.status).toBe(200)
            expect(data).toEqual({ url: checkoutUrl })
        })
    })

    describe('Error Handling', () => {
        it('returns error when customer creation fails', async () => {
            const session = createMockSession({ user: { stripeCustomerId: null } })
            mockGetServerSession(session)

            ;(stripe.customers.create as jest.Mock).mockRejectedValue(new Error('Stripe API error'))

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(500)
        })

        it('returns error when checkout session creation fails', async () => {
            const session = createMockSession({ user: { stripeCustomerId: 'cus_test' } })
            mockGetServerSession(session)

            ;(stripe.checkout.sessions.create as jest.Mock).mockRejectedValue(new Error('Invalid price ID'))

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            const response = await POST(request as any)
            expect(response.status).toBe(500)
        })
    })

    describe('Metadata & Tracking', () => {
        it('includes user ID in Stripe metadata for tracking', async () => {
            const userId = 'test-user-123'
            const session = createMockSession({
                user: { id: userId, stripeCustomerId: 'cus_test' },
            })
            mockGetServerSession(session)

            ;(stripe.checkout.sessions.create as jest.Mock).mockResolvedValue({
                url: 'https://checkout.stripe.com/test',
            })

            const request = new Request('http://localhost:3000/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priceId: PRO_PRICE }),
            })

            await POST(request as any)

            expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    subscription_data: {
                        metadata: { userId },
                    },
                })
            )
        })
    })
})
