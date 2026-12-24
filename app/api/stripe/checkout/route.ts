import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { stripe } from '@/lib/stripe'
import { sql } from '@/lib/db'
import { CREDIT_PACK_PRICE_ID } from '@/lib/credits/config'

// Only prices we sell. Any other price in the Stripe account would otherwise grant Pro.
function allowedPriceIds(): string[] {
    return [process.env.STRIPE_PRICE_MONTHLY, process.env.STRIPE_PRICE_YEARLY, CREDIT_PACK_PRICE_ID].filter(
        (id): id is string => Boolean(id)
    )
}

export async function POST(request: NextRequest) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await request.json()
    const { priceId, locale = 'en' } = body as { priceId: string; locale?: string }

    if (typeof priceId !== 'string' || !allowedPriceIds().includes(priceId)) {
        return NextResponse.json({ error: 'Invalid price' }, { status: 400 })
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL!

    let customerId = session.user.stripeCustomerId

    if (!customerId) {
        const customer = await stripe.customers.create({
            email: session.user.email,
            name: session.user.name ?? undefined,
            metadata: { userId: session.user.id },
        })
        customerId = customer.id

        await sql`
            UPDATE users SET stripe_customer_id = ${customerId} WHERE id = ${session.user.id}
        `
    }

    const isCreditPack = priceId === CREDIT_PACK_PRICE_ID
    const metadata = { userId: session.user.id, ...(isCreditPack && { kind: 'credit_pack' }) }

    const checkoutSession = await stripe.checkout.sessions.create({
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        mode: isCreditPack ? 'payment' : 'subscription',
        success_url: `${appUrl}/${locale}/dashboard?checkout=success`,
        cancel_url: `${appUrl}/${locale}/pricing?checkout=cancelled`,
        ...(isCreditPack ? { metadata } : { subscription_data: { metadata } }),
    })

    return NextResponse.json({ url: checkoutSession.url })
}
